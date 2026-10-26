// The semantic index's passes (docs/plans/s2-semantic-index.md; EA9,
// docs/plans/ea9-semantic-index-by-change.md). A pass by change reads the
// documents a change set reaches (§1), builds them by id, embeds the ones
// whose text changed and drops the vectors of blocks no longer documents. A
// whole pass reads every document, for a store with nothing to go on. Runs
// in the worker, and in tests with a fake embedder.

import { createHash } from 'node:crypto'
import { DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { canonicalParentsOf } from '../services/placements.js'
import { documentText, listSemanticDocuments, semanticDocuments, type SemanticDocument } from '../services/semantic-documents.js'
import { encodeVector, type VectorIndex, type VectorStore } from './vector-store.js'
import type { SemanticChanges } from './worker-protocol.js'

/** Embed documents; called only when a pass has something to embed. */
export type EmbedDocuments = (texts: string[]) => Promise<Float32Array[]>

export interface PassResult {
  /** Blocks the index holds after it. */
  total: number
  /** Documents it built. */
  read: number
  embedded: number
  removed: number
}

const BATCH = 64
/** Documents a pass by change builds in one read. */
const SLICE = 2000

/** Ids bound as one JSON list. */
const IN = 'IN (SELECT value FROM json_each(?))'

/** What a document's text is to the store: the text a model embeds, and its hash. */
function wantedOf(docs: readonly SemanticDocument[]): Array<{ blockId: string; text: string; hash: string }> {
  return docs.map((d) => {
    const text = documentText(d, 'full')
    return { blockId: d.blockId, text, hash: createHash('sha1').update(text).digest('hex') }
  })
}

/** Embed the stale documents, a batch at a time, into the store and the index. */
async function embedStale(
  store: VectorStore,
  index: VectorIndex,
  embed: EmbedDocuments,
  stale: ReadonlyArray<{ blockId: string; text: string; hash: string }>,
  onBatch: (n: number) => void = () => {},
): Promise<void> {
  for (let i = 0; i < stale.length; i += BATCH) {
    const batch = stale.slice(i, i + BATCH)
    const vectors = await embed(batch.map((b) => b.text))
    const rows = batch.map((b, k) => ({ blockId: b.blockId, hash: b.hash, vector: encodeVector(vectors[k]!) }))
    store.put(rows)
    for (const r of rows) index.set(r.blockId, r.vector.q8, r.vector.scale)
    onBatch(batch.length)
  }
}

/** Every document: a store emptied, another model, or nothing else to go on. */
export async function runPass(
  ctx: Ctx,
  store: VectorStore,
  index: VectorIndex,
  embed: EmbedDocuments,
  onProgress: (indexed: number, total: number) => void = () => {},
): Promise<PassResult> {
  // One read transaction, so every query sees the same state of the index
  // while the window keeps writing.
  const docs = ctx.db.transaction(() => listSemanticDocuments(ctx).filter((d) => d.excludedBy.length === 0))()
  const wanted = wantedOf(docs)
  const stored = store.hashes()
  const keep = new Set(wanted.map((w) => w.blockId))
  const gone = [...stored.keys()].filter((id) => !keep.has(id))
  store.remove(gone)
  for (const id of gone) index.delete(id)

  const stale = wanted.filter((w) => stored.get(w.blockId) !== w.hash)
  let indexed = wanted.length - stale.length
  onProgress(indexed, wanted.length)
  await embedStale(store, index, embed, stale, (n) => {
    indexed += n
    onProgress(indexed, wanted.length)
  })
  return { total: wanted.length, read: docs.length, embedded: stale.length, removed: gone.length }
}

/**
 * The blocks whose documents `changes` can have changed (§1's table): the
 * blocks named; the rows one and two levels under a block renamed, by their
 * home placement, and the holders of a value naming it; the rows one level
 * under a block moved, and every row under it when a move leaves or enters
 * Tags, Properties, or the Calendar's years and months, whose rules read
 * the whole chain.
 */
export function reachOf(ctx: Ctx, changes: SemanticChanges): Set<string> {
  const db = ctx.db
  const reach = new Set([...changes.blocks, ...changes.renamed, ...changes.moved, ...changes.lists])
  const add = (ids: Iterable<string>) => {
    for (const id of ids) reach.add(id)
  }

  /** The rows whose home placement is under one of `parents`. */
  const under = (parents: readonly string[]): string[] => {
    if (parents.length === 0) return []
    const placed = statement(db, `SELECT DISTINCT block_id FROM placements WHERE parent_id ${IN}`, { pluck: true }).all(JSON.stringify(parents)) as string[]
    const among = new Set(parents)
    return [...canonicalParentsOf(ctx, placed)].filter(([, parent]) => parent !== null && among.has(parent)).map(([id]) => id)
  }

  /** The chain above a block by home placements, nearest first. */
  const parent = new Map<string, string | null>()
  const chainOf = (id: string): string[] => {
    const chain: string[] = []
    const seen = new Set([id])
    for (let at = id; ; ) {
      if (!parent.has(at)) parent.set(at, canonicalParentsOf(ctx, [at]).get(at) ?? null)
      const p = parent.get(at)!
      if (p === null || seen.has(p)) return chain
      chain.push(p)
      seen.add(p)
      at = p
    }
  }
  /** Under Tags or Properties, or a year or a month of the Calendar: the rules reading the chain change for what moves in or out. */
  const structural = (id: string): boolean => {
    if (id === TAGS_BLOCK_ID || id === PROPERTIES_BLOCK_ID || id === DAYS_BLOCK_ID) return true
    const chain = chainOf(id)
    const depth = chain.indexOf(DAYS_BLOCK_ID) + 1
    return chain.includes(TAGS_BLOCK_ID) || chain.includes(PROPERTIES_BLOCK_ID) || depth === 1 || depth === 2
  }

  const children = under(changes.renamed)
  add(children)
  add(under(children))
  if (changes.renamed.length > 0) {
    add(
      statement(
        db,
        `SELECT DISTINCT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id ${IN}`,
        { pluck: true },
      ).all(JSON.stringify(changes.renamed)) as string[],
    )
  }

  if (changes.moved.length > 0) {
    if ([...changes.lists, ...changes.moved].some(structural)) {
      const seen = new Set(changes.moved)
      for (let level = under(changes.moved); level.length > 0; ) {
        level = level.filter((id) => !seen.has(id))
        for (const id of level) seen.add(id)
        add(level)
        level = under(level)
      }
    } else {
      add(under(changes.moved))
    }
  }
  return reach
}

/** Build `ids`' documents, embed the ones whose text changed, and drop the vectors of the rest. */
async function passOver(
  ctx: Ctx,
  store: VectorStore,
  index: VectorIndex,
  embed: EmbedDocuments,
  ids: readonly string[],
): Promise<{ read: number; embedded: number; removed: number }> {
  const docs = ctx.db.transaction(() => semanticDocuments(ctx, ids).filter((d) => d.excludedBy.length === 0))()
  const wanted = wantedOf(docs)
  const stored = store.hashesOf(ids)
  const keep = new Set(wanted.map((w) => w.blockId))
  const gone = ids.filter((id) => !keep.has(id) && stored.has(id))
  store.remove(gone)
  for (const id of gone) index.delete(id)
  const stale = wanted.filter((w) => stored.get(w.blockId) !== w.hash)
  await embedStale(store, index, embed, stale)
  return { read: docs.length, embedded: stale.length, removed: gone.length }
}

/** A pass by change: the documents `changes` reach, a slice at a time. */
export async function runChanges(
  ctx: Ctx,
  store: VectorStore,
  index: VectorIndex,
  embed: EmbedDocuments,
  changes: SemanticChanges,
): Promise<PassResult> {
  const reach = [...ctx.db.transaction(() => reachOf(ctx, changes))()]
  const result: PassResult = { total: 0, read: 0, embedded: 0, removed: 0 }
  for (let i = 0; i < reach.length; i += SLICE) {
    const r = await passOver(ctx, store, index, embed, reach.slice(i, i + SLICE))
    result.read += r.read
    result.embedded += r.embedded
    result.removed += r.removed
  }
  result.total = index.size
  return result
}

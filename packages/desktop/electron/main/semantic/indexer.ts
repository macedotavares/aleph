// The semantic index's passes (docs/plans/s2-semantic-index.md; EA9,
// docs/plans/ea9-semantic-index-by-change.md). A pass by change reads the
// documents a change set reaches (§1); a whole pass reads every block, a
// slice at a time (§2), for a store with nothing to go on. Either builds the
// documents by id, embeds the ones whose text changed, and takes out of the
// search the vectors of blocks no longer documents: kept while the block is
// in the index (the trash, a rule), so a restore embeds nothing, and deleted
// once it is gone. Runs in the worker, and in tests with a fake embedder.

import { createHash } from 'node:crypto'
import { DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID, present } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { ownFieldsBelowArm } from '../services/node-places.js'
import { canonicalParentsOf, pageParentsOf } from '../services/ancestor-paths.js'
import { documentText, semanticDocuments, type SemanticDocument } from '../services/semantic-documents.js'
import { encodeVector, type VectorIndex, type VectorStore, type WholePass } from './vector-store.js'
import type { SemanticChanges } from './worker-protocol.js'

/** Embed documents; called only when a pass has something to embed. */
export type EmbedDocuments = (texts: string[]) => Promise<Float32Array[]>

export interface PassResult {
  /** Blocks the index holds after it. */
  total: number
  /** Documents it built. */
  read: number
  embedded: number
  /** Vectors taken out of the search. */
  removed: number
  /** The blocks whose vector it made, took out or brought back: what an answer kept by the worker is tested against. */
  changed: Set<string>
}

const BATCH = 64
/** Blocks a pass builds the documents of in one read. */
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
    const rows = batch.map((b, k) => ({ blockId: b.blockId, hash: b.hash, vector: encodeVector(present(vectors[k])) }))
    store.put(rows)
    for (const r of rows) index.set(r.blockId, r.vector.q8, r.vector.scale)
    onBatch(batch.length)
  }
}

/**
 * The blocks whose documents `changes` can have changed (§1's table): the
 * blocks named; the rows one and two levels under a block renamed, by their
 * home placement, and the holders of a value naming it; the rows one level
 * under a block moved, and every row under it when a move leaves or enters
 * Tags, Properties, or the Calendar's years and months, whose rules read
 * the whole chain. A level under a block is its rows and the nodes with no
 * row of its own that its fields hold, as the chain above a row climbs
 * (`pageParentsOf`): the rows under a typed value read its holder as their
 * grandparent. A value's holders changing names the value as moved, so the
 * rows under it are reached.
 */
function reachOf(ctx: Ctx, changes: SemanticChanges): Set<string> {
  const db = ctx.db
  const reach = new Set([...changes.blocks, ...changes.renamed, ...changes.moved, ...changes.lists])
  const add = (ids: Iterable<string>) => {
    for (const id of ids) reach.add(id)
  }

  /** The nodes with no row of its own that the fields of `parents` hold. */
  const valuesOf = (parents: readonly string[]): string[] => {
    if (parents.length === 0) return []
    return statement(db, `WITH held(id) AS (SELECT value FROM json_each(?)) ${ownFieldsBelowArm('held')}`, { pluck: true }).all(
      JSON.stringify(parents),
    ) as string[]
  }

  /** The rows whose home placement is under one of `parents`. */
  const rowsUnder = (parents: readonly string[]): string[] => {
    if (parents.length === 0) return []
    const placed = statement(db, `SELECT DISTINCT block_id FROM placements WHERE parent_id ${IN}`, { pluck: true }).all(JSON.stringify(parents)) as string[]
    const among = new Set(parents)
    return [...canonicalParentsOf(ctx, placed)].filter(([, parent]) => parent !== null && among.has(parent)).map(([id]) => id)
  }

  /** One level under `parents`: their rows, and the values their fields hold with no row of their own. */
  const under = (parents: readonly string[]): string[] => [...rowsUnder(parents), ...valuesOf(parents)]

  /** The chain above a block by home placements, and by holders for a node with no row, nearest first. */
  const parent = new Map<string, string | null>()
  const chainOf = (id: string): string[] => {
    const chain: string[] = []
    const seen = new Set([id])
    for (let at = id; ; ) {
      if (!parent.has(at)) parent.set(at, pageParentsOf(ctx, [at]).get(at) ?? null)
      const p = parent.get(at) ?? null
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

/**
 * Build `ids`' documents and embed the ones whose text changed. A vector
 * whose block is no document leaves the search, kept while the block is in
 * the index and deleted once it is gone; one whose block is a document of
 * the same text again comes back with no model call.
 */
async function passOver(
  ctx: Ctx,
  store: VectorStore,
  index: VectorIndex,
  embed: EmbedDocuments,
  ids: readonly string[],
): Promise<Omit<PassResult, 'total'>> {
  const { docs, existing } = ctx.db.transaction(() => ({
    docs: semanticDocuments(ctx, ids).filter((d) => d.excludedBy.length === 0),
    existing: new Set(statement(ctx.db, `SELECT id FROM blocks WHERE id ${IN}`, { pluck: true }).all(JSON.stringify(ids)) as string[]),
  }))()
  const wanted = wantedOf(docs)
  const stored = store.hashesOf(ids)
  const written = new Set(wanted.map((w) => w.blockId))
  const absent = ids.filter((id) => !written.has(id) && stored.has(id))
  const gone = absent.filter((id) => !existing.has(id))
  const kept = absent.filter((id) => existing.has(id) && present(stored.get(id)).live)
  store.remove(gone)
  store.setLive(kept, false)
  for (const id of [...gone, ...kept]) index.delete(id)
  const back = wanted.filter((w) => stored.get(w.blockId)?.hash === w.hash && !present(stored.get(w.blockId)).live).map((w) => w.blockId)
  store.setLive(back, true)
  store.loadInto(index, back)
  const stale = wanted.filter((w) => stored.get(w.blockId)?.hash !== w.hash)
  await embedStale(store, index, embed, stale)
  const changed = new Set([...gone, ...kept, ...back, ...stale.map((w) => w.blockId)])
  return { read: docs.length, embedded: stale.length, removed: gone.length + kept.length, changed }
}

/** A slice's result added to the pass's. */
function addUp(into: PassResult, r: Omit<PassResult, 'total'>): void {
  into.read += r.read
  into.embedded += r.embedded
  into.removed += r.removed
  for (const id of r.changed) into.changed.add(id)
}

/**
 * Every block, a slice at a time in the index's order, from the block past
 * `from` (§2): a first build, or a check after a rebuild or a crash. Then
 * the vectors of blocks gone from the index are deleted, a slice of the
 * store at a time. `onSlice` keeps where it got to, so a quit resumes
 * there, and how far, of how many blocks.
 */
export async function runWhole(
  ctx: Ctx,
  store: VectorStore,
  index: VectorIndex,
  embed: EmbedDocuments,
  options: {
    from?: number
    slice?: number
    onSlice?: (to: number, done: number, total: number, changed: ReadonlySet<string>) => void
  } = {},
): Promise<PassResult> {
  const slice = options.slice ?? SLICE
  let from = options.from ?? 0
  const db = ctx.db
  const total = statement(db, 'SELECT COUNT(*) FROM blocks', { pluck: true }).get() as number
  let done = statement(db, 'SELECT COUNT(*) FROM blocks WHERE rowid <= ?', { pluck: true }).get(from) as number
  const result: PassResult = { total: 0, read: 0, embedded: 0, removed: 0, changed: new Set() }
  options.onSlice?.(from, Math.min(done, total), total, new Set())
  for (;;) {
    const rows = statement(db, 'SELECT rowid, id FROM blocks WHERE rowid > ? ORDER BY rowid LIMIT ?', { raw: true }).all(from, slice) as Array<
      [number, string]
    >
    if (rows.length === 0) break
    const r = await passOver(ctx, store, index, embed, rows.map((row) => row[1]))
    addUp(result, r)
    from = present(rows.at(-1))[0]
    done += rows.length
    options.onSlice?.(from, Math.min(done, total), total, r.changed)
  }
  for (let after = ''; ; ) {
    const ids = store.idsAfter(after, slice)
    if (ids.length === 0) break
    const existing = new Set(statement(db, `SELECT id FROM blocks WHERE id ${IN}`, { pluck: true }).all(JSON.stringify(ids)) as string[])
    const gone = ids.filter((id) => !existing.has(id))
    store.remove(gone)
    for (const id of gone) {
      index.delete(id)
      result.changed.add(id)
    }
    result.removed += gone.length
    after = present(ids.at(-1))
  }
  result.total = index.size
  return result
}

/**
 * The whole pass a worker owes as it starts (§2): a first build for a store
 * made or emptied now; from the first block again after the document rules
 * changed, the index was built again, or the last worker crashed; else the
 * one a quit left under way, or none.
 */
export function wholeOwed(state: {
  fresh: boolean
  left: WholePass | null
  documentsChanged: boolean
  rebuilt: boolean
  crashed: boolean
}): WholePass | null {
  if (state.fresh) return { kind: 'build', from: 0 }
  if (state.documentsChanged || state.rebuilt || state.crashed) return { kind: state.left?.kind ?? 'check', from: 0 }
  return state.left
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
  const result: PassResult = { total: 0, read: 0, embedded: 0, removed: 0, changed: new Set() }
  for (let i = 0; i < reach.length; i += SLICE) addUp(result, await passOver(ctx, store, index, embed, reach.slice(i, i + SLICE)))
  result.total = index.size
  return result
}

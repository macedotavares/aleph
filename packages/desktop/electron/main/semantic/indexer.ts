// One pass of the semantic index (docs/plans/s2-semantic-index.md): build
// every block's document, embed the ones whose text changed since their
// vector was made, and drop the vectors of blocks that are gone or now left
// out. A parent's rename changes its children's documents, and the hash
// catches that with no bookkeeping. Runs in the worker, and in tests with a
// fake embedder.

import { createHash } from 'node:crypto'
import type { Ctx } from '../services/context.js'
import { documentText, listSemanticDocuments } from '../services/semantic-documents.js'
import { encodeVector, type VectorIndex, type VectorStore } from './vector-store.js'

/** Embed documents; called only when a pass has something to embed. */
export type EmbedDocuments = (texts: string[]) => Promise<Float32Array[]>

export interface PassResult {
  /** Blocks the index should hold. */
  total: number
  embedded: number
  removed: number
}

const BATCH = 64

export async function runPass(
  ctx: Ctx,
  store: VectorStore,
  index: VectorIndex,
  embed: EmbedDocuments,
  onProgress: (indexed: number, total: number) => void = () => {},
): Promise<PassResult> {
  // One read transaction, so every query sees the same state of the index
  // while the window keeps writing.
  const docs = ctx.db.transaction(() =>
    listSemanticDocuments(ctx).filter((d) => d.excludedBy.length === 0),
  )()
  const wanted = docs.map((d) => {
    const text = documentText(d, 'full')
    return { blockId: d.blockId, text, hash: createHash('sha1').update(text).digest('hex') }
  })
  const stored = store.hashes()
  const keep = new Set(wanted.map((w) => w.blockId))
  const gone = [...stored.keys()].filter((id) => !keep.has(id))
  store.remove(gone)
  for (const id of gone) index.delete(id)

  const stale = wanted.filter((w) => stored.get(w.blockId) !== w.hash)
  let indexed = wanted.length - stale.length
  onProgress(indexed, wanted.length)
  for (let i = 0; i < stale.length; i += BATCH) {
    const batch = stale.slice(i, i + BATCH)
    const vectors = await embed(batch.map((b) => b.text))
    const rows = batch.map((b, k) => ({ blockId: b.blockId, hash: b.hash, vector: encodeVector(vectors[k]!) }))
    store.put(rows)
    for (const r of rows) index.set(r.blockId, r.vector.q8, r.vector.scale)
    indexed += batch.length
    onProgress(indexed, wanted.length)
  }
  return { total: wanted.length, embedded: stale.length, removed: gone.length }
}

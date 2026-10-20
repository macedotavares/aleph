// The semantic index's vectors (docs/plans/s2-semantic-index.md): one per
// block, as 32-bit floats, in `vectors.db` beside the workspace's index, a
// file no rebuild touches. int8 cost granite-97m 0.013 MRR in S1's harness,
// so the vectors stay whole: 1.5 KB a block. It is a cache, derived from
// the index and the model: a different model or format empties it, and
// nothing in it migrates.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import type { SemanticHit } from '@aleph/shared'

/** Bumped when the table's shape changes; a mismatch starts the cache over. */
const FORMAT = '1'

export interface VectorStore {
  /** The text hash each stored block's vector was made from. */
  hashes(): Map<string, string>
  put(rows: ReadonlyArray<{ blockId: string; hash: string; vector: Float32Array }>): void
  remove(blockIds: readonly string[]): void
  /** Every stored vector, for the index a worker searches. */
  loadInto(index: VectorIndex): void
  close(): void
}

export function openVectorStore(path: string, model: { id: string; dimensions: number }): VectorStore {
  const db: Db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS vectors (
      block_id  TEXT PRIMARY KEY,
      text_hash TEXT NOT NULL,
      vector    BLOB NOT NULL
    );
  `)
  const meta = (key: string) =>
    (db.prepare('SELECT value FROM meta WHERE key = ?').pluck().get(key) as string | undefined) ?? null
  const stamp = { format: FORMAT, model: model.id, dimensions: String(model.dimensions) }
  if (Object.entries(stamp).some(([k, v]) => meta(k) !== v)) {
    db.transaction(() => {
      db.exec('DELETE FROM vectors')
      const set = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
      for (const [k, v] of Object.entries(stamp)) set.run(k, v)
    })()
  }

  const upsert = db.prepare(
    'INSERT OR REPLACE INTO vectors (block_id, text_hash, vector) VALUES (?, ?, ?)',
  )
  const del = db.prepare('DELETE FROM vectors WHERE block_id = ?')
  return {
    hashes() {
      const rows = db.prepare('SELECT block_id, text_hash FROM vectors').all() as Array<{ block_id: string; text_hash: string }>
      return new Map(rows.map((r) => [r.block_id, r.text_hash]))
    },
    put: db.transaction((rows: ReadonlyArray<{ blockId: string; hash: string; vector: Float32Array }>) => {
      for (const r of rows) {
        const v = r.vector
        upsert.run(r.blockId, r.hash, Buffer.from(v.buffer, v.byteOffset, v.byteLength))
      }
    }),
    remove: db.transaction((ids: readonly string[]) => {
      for (const id of ids) del.run(id)
    }),
    loadInto(index) {
      for (const r of db.prepare('SELECT block_id, vector FROM vectors').iterate() as Iterable<{ block_id: string; vector: Buffer }>) {
        index.set(r.block_id, new Float32Array(r.vector.buffer.slice(r.vector.byteOffset, r.vector.byteOffset + r.vector.byteLength)))
      }
    },
    close() {
      db.close()
    },
  }
}

/**
 * The vectors a worker searches, in one array: brute-force cosine over
 * 100,000 blocks of 384 dimensions takes tens of milliseconds.
 */
export class VectorIndex {
  private ids: string[] = []
  private slots = new Map<string, number>()
  private data: Float32Array
  private capacity: number

  constructor(readonly dimensions: number, capacity = 1024) {
    this.capacity = capacity
    this.data = new Float32Array(capacity * dimensions)
  }

  get size(): number {
    return this.ids.length
  }

  set(blockId: string, v: Float32Array): void {
    let slot = this.slots.get(blockId)
    if (slot === undefined) {
      slot = this.ids.length
      if (slot >= this.capacity) this.grow()
      this.ids.push(blockId)
      this.slots.set(blockId, slot)
    }
    this.data.set(v, slot * this.dimensions)
  }

  /** A block's stored vector, or undefined when it has none. */
  get(blockId: string): Float32Array | undefined {
    const slot = this.slots.get(blockId)
    if (slot === undefined) return undefined
    return this.data.subarray(slot * this.dimensions, (slot + 1) * this.dimensions)
  }

  /** The last slot moves into the freed one, so the array stays dense. */
  delete(blockId: string): void {
    const slot = this.slots.get(blockId)
    if (slot === undefined) return
    const last = this.ids.length - 1
    if (slot !== last) {
      const moved = this.ids[last]!
      this.data.copyWithin(slot * this.dimensions, last * this.dimensions, (last + 1) * this.dimensions)
      this.ids[slot] = moved
      this.slots.set(moved, slot)
    }
    this.ids.pop()
    this.slots.delete(blockId)
  }

  /** The `limit` blocks closest to `query`, a unit vector, closest first; `keep` narrows the blocks read. */
  search(query: Float32Array, limit: number, keep?: (blockId: string) => boolean): SemanticHit[] {
    const d = this.dimensions
    const top: SemanticHit[] = []
    let floor = -Infinity
    for (let i = 0; i < this.ids.length; i++) {
      if (keep !== undefined && !keep(this.ids[i]!)) continue
      let score = 0
      const at = i * d
      for (let k = 0; k < d; k++) score += this.data[at + k]! * query[k]!
      if (top.length === limit && score <= floor) continue
      top.push({ blockId: this.ids[i]!, score })
      if (top.length > limit) {
        top.sort((a, b) => b.score - a.score)
        top.length = limit
      }
      if (top.length === limit) floor = Math.min(...top.map((h) => h.score))
    }
    return top.sort((a, b) => b.score - a.score)
  }

  private grow(): void {
    this.capacity *= 2
    const data = new Float32Array(this.capacity * this.dimensions)
    data.set(this.data)
    this.data = data
  }
}

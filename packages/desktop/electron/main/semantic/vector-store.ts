// The semantic index's vectors (docs/plans/s2-semantic-index.md; EA9,
// docs/plans/ea9-semantic-index-by-change.md): one per block, in
// `vectors.db` beside the workspace's index, a file no rebuild touches. Each
// is kept twice: as int8 with one scale, which the worker holds and a search
// scores, 388 bytes a block; and as float16, which a search reads back for
// its best candidates to rank them as the float vectors would. On showoff's
// vectors the int8 search alone keeps 95 to 97% of each top ten, and the
// re-rank of its best 50 gives the float top ten exactly (2026-10-26). It
// is a cache, derived from the index and the model: a different model or
// format empties it, and nothing in it migrates.

import Database from 'better-sqlite3'
import type { Database as Db } from 'better-sqlite3'
import type { SemanticHit } from '@aleph/shared'
import { loadKernel, type DotKernel } from './kernel.js'
import type { SemanticChanges } from './worker-protocol.js'
import { present } from '@aleph/shared'

/** Bumped when the table's shape changes; a mismatch starts the cache over. */
const FORMAT = '2'

/** A vector as the store keeps it: int8 with its scale for the search, float16 for the re-rank. */
export interface EncodedVector {
  q8: Int8Array
  /** What one step of `q8` is worth: `v[k]` is about `q8[k] * scale`. */
  scale: number
  f16: Float16Array
}

/** A unit vector encoded: each component in steps of its largest over 127. */
export function encodeVector(v: Float32Array): EncodedVector {
  let max = 0
  for (let k = 0; k < v.length; k++) max = Math.max(max, Math.abs((v[k] ?? 0)))
  const scale = max === 0 ? 1 : max / 127
  const q8 = new Int8Array(v.length)
  for (let k = 0; k < v.length; k++) q8[k] = Math.round((v[k] ?? 0) / scale)
  return { q8, scale, f16: Float16Array.from(v) }
}

interface StoredVector {
  blockId: string
  /** The hash of the document text it was made from. */
  hash: string
  vector: EncodedVector
}

/** A whole pass owed or under way (EA9 plan, §2): a first build, or a check of a full store; from the block after `from`, by rowid. */
export interface WholePass {
  kind: 'build' | 'check'
  from: number
}

export interface VectorStore {
  /** Made, or emptied for another model or format, by this open. */
  readonly fresh: boolean
  /** The text hash each stored block's vector was made from. */
  hashes(): Map<string, string>
  /** The text hash of `blockIds`' vectors, and whether a search reads each. */
  hashesOf(blockIds: readonly string[]): Map<string, { hash: string; live: boolean }>
  /** Up to `limit` stored ids past `after`, in order: a walk of the store a slice at a time. */
  idsAfter(after: string, limit: number): string[]
  put(rows: readonly StoredVector[]): void
  remove(blockIds: readonly string[]): void
  /** In or out of the search: a block in the trash keeps its vector for its restore. */
  setLive(blockIds: readonly string[], live: boolean): void
  /** The stored vectors a search reads, every one or those of `blockIds`, into the index a worker searches. */
  loadInto(index: VectorIndex, blockIds?: readonly string[]): void
  /** The float16 vectors of `blockIds`, for a re-rank. */
  exactOf(blockIds: readonly string[]): Map<string, Float16Array>
  /** Keep what the session sent until a pass takes it, across a quit or a crash. */
  addPending(changes: SemanticChanges): void
  /** What is kept, and the last row of it: a later `addPending` lands past `upTo`. */
  pending(): { upTo: number; changes: SemanticChanges }
  /** A pass took what was kept up to `upTo`. */
  donePending(upTo: number): void
  /** A whole pass under way, which a quit leaves to the next launch. */
  whole(): WholePass | null
  setWhole(pass: WholePass | null): void
  /** The version of the document rules the vectors were made under (`DOCUMENTS_VERSION`). */
  documents(): number | null
  setDocuments(version: number): void
  /** Whether the last worker on it ended without its stop: a crash, or a worker that died. */
  crashed(): boolean
  /** A worker began on it; `stop` says it ended as it should. */
  begin(): void
  stop(): void
  close(): void
}

/** The kinds a pending row has, by the field of `SemanticChanges` it came in. */
const PENDING_KINDS = ['blocks', 'renamed', 'moved', 'lists'] as const satisfies ReadonlyArray<keyof SemanticChanges>

/** A typed array's bytes, for a BLOB. */
const bytesOf = (a: Int8Array | Float16Array): Buffer => Buffer.from(a.buffer, a.byteOffset, a.byteLength)

export function openVectorStore(path: string, model: { id: string; dimensions: number }): VectorStore {
  const db: Db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const meta = (key: string) =>
    (db.prepare('SELECT value FROM meta WHERE key = ?').pluck().get(key) as string | undefined) ?? null
  const stamp = { format: FORMAT, model: model.id, dimensions: String(model.dimensions) }
  const fresh = Object.entries(stamp).some(([k, v]) => meta(k) !== v)
  if (fresh) {
    db.transaction(() => {
      db.exec('DROP TABLE IF EXISTS vectors; DELETE FROM meta')
      const set = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)')
      for (const [k, v] of Object.entries(stamp)) set.run(k, v)
    })()
  }
  // `live`: whether a search reads it. `pending`: what the session sent, a
  // row each, numbered so a row written again lands past a pass that read
  // the first.
  db.exec(`
    CREATE TABLE IF NOT EXISTS vectors (
      block_id  TEXT PRIMARY KEY,
      text_hash TEXT NOT NULL,
      live      INTEGER NOT NULL DEFAULT 1,
      scale     REAL NOT NULL,
      q8        BLOB NOT NULL,
      f16       BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pending (
      seq      INTEGER PRIMARY KEY AUTOINCREMENT,
      kind     TEXT NOT NULL,
      block_id TEXT NOT NULL,
      UNIQUE (kind, block_id)
    );
  `)

  const upsert = db.prepare(
    'INSERT OR REPLACE INTO vectors (block_id, text_hash, live, scale, q8, f16) VALUES (?, ?, 1, ?, ?, ?)',
  )
  const del = db.prepare('DELETE FROM vectors WHERE block_id = ?')
  const exact = db.prepare('SELECT block_id, f16 FROM vectors WHERE block_id IN (SELECT value FROM json_each(?))')
  const hashesOf = db.prepare('SELECT block_id, text_hash, live FROM vectors WHERE block_id IN (SELECT value FROM json_each(?))')
  const addPending = db.prepare('INSERT OR REPLACE INTO pending (kind, block_id) VALUES (?, ?)')
  const setMeta = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
  const dropMeta = db.prepare('DELETE FROM meta WHERE key = ?')
  return {
    fresh,
    hashes() {
      const rows = db.prepare('SELECT block_id, text_hash FROM vectors').all() as Array<{ block_id: string; text_hash: string }>
      return new Map(rows.map((r) => [r.block_id, r.text_hash]))
    },
    hashesOf(ids) {
      if (ids.length === 0) return new Map()
      const rows = hashesOf.all(JSON.stringify(ids)) as Array<{ block_id: string; text_hash: string; live: number }>
      return new Map(rows.map((r) => [r.block_id, { hash: r.text_hash, live: r.live === 1 }]))
    },
    idsAfter(after, limit) {
      return db.prepare('SELECT block_id FROM vectors WHERE block_id > ? ORDER BY block_id LIMIT ?').pluck().all(after, limit) as string[]
    },
    setLive(ids, live) {
      if (ids.length === 0) return
      db.prepare('UPDATE vectors SET live = ? WHERE block_id IN (SELECT value FROM json_each(?))').run(live ? 1 : 0, JSON.stringify(ids))
    },
    put: db.transaction((rows: readonly StoredVector[]) => {
      for (const r of rows) upsert.run(r.blockId, r.hash, r.vector.scale, bytesOf(r.vector.q8), bytesOf(r.vector.f16))
    }),
    remove: db.transaction((ids: readonly string[]) => {
      for (const id of ids) del.run(id)
    }),
    loadInto(index, ids) {
      const rows = (
        ids === undefined
          ? db.prepare('SELECT block_id, scale, q8 FROM vectors WHERE live = 1').iterate()
          : db.prepare('SELECT block_id, scale, q8 FROM vectors WHERE live = 1 AND block_id IN (SELECT value FROM json_each(?))').iterate(JSON.stringify(ids))
      ) as Iterable<{ block_id: string; scale: number; q8: Buffer }>
      for (const r of rows) index.set(r.block_id, new Int8Array(r.q8.buffer, r.q8.byteOffset, r.q8.byteLength), r.scale)
    },
    exactOf(ids) {
      const out = new Map<string, Float16Array>()
      if (ids.length === 0) return out
      for (const r of exact.all(JSON.stringify(ids)) as Array<{ block_id: string; f16: Buffer }>) {
        // A copy, aligned for two-byte reads.
        out.set(r.block_id, new Float16Array(r.f16.buffer.slice(r.f16.byteOffset, r.f16.byteOffset + r.f16.byteLength)))
      }
      return out
    },
    addPending: db.transaction((changes: SemanticChanges) => {
      for (const kind of PENDING_KINDS) for (const id of changes[kind]) addPending.run(kind, id)
    }),
    pending() {
      const rows = db.prepare('SELECT seq, kind, block_id FROM pending ORDER BY seq').all() as Array<{ seq: number; kind: keyof SemanticChanges; block_id: string }>
      const changes: SemanticChanges = { blocks: [], renamed: [], moved: [], lists: [] }
      for (const r of rows) changes[r.kind].push(r.block_id)
      return { upTo: rows.at(-1)?.seq ?? 0, changes }
    },
    donePending(upTo) {
      db.prepare('DELETE FROM pending WHERE seq <= ?').run(upTo)
    },
    whole() {
      const raw = meta('whole')
      return raw === null ? null : (JSON.parse(raw) as WholePass)
    },
    setWhole(pass) {
      if (pass === null) dropMeta.run('whole')
      else setMeta.run('whole', JSON.stringify(pass))
    },
    documents() {
      const raw = meta('documents')
      return raw === null ? null : Number(raw)
    },
    setDocuments(version) {
      setMeta.run('documents', String(version))
    },
    crashed() {
      return meta('session') === 'open'
    },
    begin() {
      setMeta.run('session', 'open')
    },
    stop() {
      setMeta.run('session', 'stopped')
    },
    close() {
      db.close()
    },
  }
}

/**
 * The vectors a worker searches: int8 rows in the kernel's memory, each
 * padded to a multiple of 16 bytes, with a scale each. The last row moves
 * into a deleted one's place, so the rows stay dense. After them in the
 * memory sit a query and the rows' products, rewritten by each search.
 */
export class VectorIndex {
  private readonly kernel: DotKernel = loadKernel()
  /** The bytes a row takes. */
  private readonly stride: number
  private ids: string[] = []
  private slots = new Map<string, number>()
  private scales = new Float32Array(0)
  private capacity = 0

  constructor(readonly dimensions: number, capacity = 1024) {
    this.stride = Math.ceil(dimensions / 16) * 16
    this.reserve(capacity)
  }

  get size(): number {
    return this.ids.length
  }

  /** A block's int8 vector and its scale, as `encodeVector` makes them. */
  set(blockId: string, q8: Int8Array, scale: number): void {
    let slot = this.slots.get(blockId)
    if (slot === undefined) {
      slot = this.ids.length
      if (slot >= this.capacity) this.reserve(this.capacity * 2)
      this.ids.push(blockId)
      this.slots.set(blockId, slot)
    }
    this.rows().set(q8.subarray(0, this.dimensions), slot * this.stride)
    this.scales[slot] = scale
  }

  /** A block's stored vector, scaled back to floats, or undefined when it has none. */
  get(blockId: string): Float32Array | undefined {
    const slot = this.slots.get(blockId)
    if (slot === undefined) return undefined
    const scale = (this.scales[slot] ?? 0)
    return Float32Array.from(this.rows().subarray(slot * this.stride, slot * this.stride + this.dimensions), (q) => q * scale)
  }

  delete(blockId: string): void {
    const slot = this.slots.get(blockId)
    if (slot === undefined) return
    const last = this.ids.length - 1
    if (slot !== last) {
      const moved = present(this.ids[last])
      this.rows().copyWithin(slot * this.stride, last * this.stride, (last + 1) * this.stride)
      this.scales[slot] = (this.scales[last] ?? 0)
      this.ids[slot] = moved
      this.slots.set(moved, slot)
    }
    this.ids.pop()
    this.slots.delete(blockId)
  }

  /**
   * The `count` blocks closest to `query`, a unit vector, by their int8
   * vectors, closest first: the candidates a re-rank reads (`nearest`).
   * `within` keeps the search to those blocks.
   */
  candidates(query: Float32Array, count: number, within?: ReadonlySet<string>): SemanticHit[] {
    const n = this.ids.length
    if (n === 0 || count <= 0) return []
    const { memory, relaxed } = this.kernel
    const queryAt = this.capacity * this.stride
    const outAt = queryAt + this.stride
    // The query in the kernel's steps: seven bits for the relaxed build.
    let max = 0
    for (let k = 0; k < this.dimensions; k++) max = Math.max(max, Math.abs((query[k] ?? 0)))
    const queryScale = max === 0 ? 1 : max / (relaxed ? 63 : 127)
    const q = new Int8Array(memory.buffer, queryAt, this.stride).fill(0)
    for (let k = 0; k < this.dimensions; k++) q[k] = Math.round((query[k] ?? 0) / queryScale)
    const best = new Best(Math.min(count, n))
    if (within === undefined) {
      this.kernel.dots(0, n, this.stride, queryAt, outAt)
      const out = new Int32Array(memory.buffer, outAt, n)
      for (let i = 0; i < n; i++) best.offer(i, (out[i] ?? 0) * (this.scales[i] ?? 0) * queryScale)
    } else {
      // A few blocks, scored here.
      const rows = this.rows()
      for (const id of within) {
        const slot = this.slots.get(id)
        if (slot === undefined) continue
        let dot = 0
        for (let k = 0, at = slot * this.stride; k < this.dimensions; k++) dot += (rows[at + k] ?? 0) * (q[k] ?? 0)
        best.offer(slot, dot * (this.scales[slot] ?? 0) * queryScale)
      }
    }
    return best.sorted().map(([slot, score]) => ({ blockId: present(this.ids[slot]), score }))
  }

  private rows(): Int8Array {
    return new Int8Array(this.kernel.memory.buffer, 0, this.capacity * this.stride)
  }

  /** Room for `capacity` rows, a query and the rows' products; the rows keep their place. */
  private reserve(capacity: number): void {
    const need = capacity * (this.stride + 4) + this.stride
    const have = this.kernel.memory.buffer.byteLength
    if (need > have) this.kernel.memory.grow(Math.ceil((need - have) / 65536))
    // The new rows' bytes held the last query and products: their padding is read.
    new Int8Array(this.kernel.memory.buffer, this.capacity * this.stride, (capacity - this.capacity) * this.stride).fill(0)
    const scales = new Float32Array(capacity)
    scales.set(this.scales.subarray(0, this.ids.length))
    this.scales = scales
    this.capacity = capacity
  }
}

/** The best `k` of the scores offered: a min-heap, its root the worst kept. */
class Best {
  private readonly slots: Int32Array
  private readonly scores: Float64Array
  private size = 0

  constructor(private readonly k: number) {
    this.slots = new Int32Array(k)
    this.scores = new Float64Array(k)
  }

  offer(slot: number, score: number): void {
    if (this.size < this.k) {
      let i = this.size++
      while (i > 0) {
        const parent = (i - 1) >> 1
        if ((this.scores[parent] ?? 0) <= score) break
        this.scores[i] = (this.scores[parent] ?? 0)
        this.slots[i] = (this.slots[parent] ?? 0)
        i = parent
      }
      this.scores[i] = score
      this.slots[i] = slot
      return
    }
    if (score <= (this.scores[0] ?? 0)) return
    let i = 0
    for (;;) {
      const left = 2 * i + 1
      if (left >= this.k) break
      const right = left + 1
      const child = right < this.k && (this.scores[right] ?? 0) < (this.scores[left] ?? 0) ? right : left
      if ((this.scores[child] ?? 0) >= score) break
      this.scores[i] = (this.scores[child] ?? 0)
      this.slots[i] = (this.slots[child] ?? 0)
      i = child
    }
    this.scores[i] = score
    this.slots[i] = slot
  }

  /** The kept, best first; equal scores by slot. */
  sorted(): Array<[slot: number, score: number]> {
    const out: Array<[number, number]> = []
    for (let i = 0; i < this.size; i++) out.push([(this.slots[i] ?? 0), (this.scores[i] ?? 0)])
    return out.sort((a, b) => b[1] - a[1] || a[0] - b[0])
  }
}

/** The candidates a re-rank reads: 40 past the ask, and twice the ask past 40. */
const poolFor = (limit: number): number => limit + Math.max(40, limit)

/**
 * The `limit` blocks closest to `query`, a unit vector, closest first, as
 * the float vectors rank them: the int8 search's best candidates, ranked
 * again by their float16 copies. `within` keeps the search to those blocks.
 */
export function nearest(
  index: VectorIndex,
  store: VectorStore,
  query: Float32Array,
  limit: number,
  within?: ReadonlySet<string>,
): SemanticHit[] {
  if (limit <= 0) return []
  const pool = index.candidates(query, poolFor(limit), within)
  const exact = store.exactOf(pool.map((c) => c.blockId))
  const ranked = pool.map((c) => {
    const v = exact.get(c.blockId)
    if (v === undefined) return c
    let score = 0
    for (let k = 0; k < v.length; k++) score += (v[k] ?? 0) * (query[k] ?? 0)
    return { blockId: c.blockId, score }
  })
  return ranked.sort((a, b) => b.score - a.score).slice(0, limit)
}

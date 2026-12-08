// The buckets EA7 measures after your answer of 2026-10-25
// (docs/plans/ea7-the-crdt-measured.md, The buckets): the workspace as `n`
// Loro documents, a block's bucket a hash of its id. A bucket holds
//
//   blocks     each of its blocks a map, as the Lists document keeps one, with
//              `lib` when the block has an entry in the Library
//   lists      the child list of each of its blocks: a movable list of
//              entries, each the block placed (`b`), a mark for a reference
//              (`r`), and for an entry a move made, the parent it came from
//              (`from`) with when and by whom (`t`, `p`)
//   <table>    the settings rows that belong to its blocks, by their keys
//
// The Library keeps no list: at a million blocks it would hold some 280,000
// entries. Its order is its view's, by creation, as today. The roots' list
// and the preamble live in the bucket of '' (the roots' parent).

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, present } from '@aleph/shared'
import type * as Loro from 'loro-crdt'
import { Growth, IndexReader, loro, record, type BlockData } from './documents.js'

/**
 * An id's bucket: FNV-1a over its characters, modulo `n`. Ids are ASCII, so
 * this is FNV-1a over their UTF-8 bytes, which the Swift side computes alike.
 */
export function bucketOf(id: string, n: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) % n
}

/** The roots' parent, as the lists name it. */
export const ROOTS = ''

/** A list's entry. */
export interface Entry {
  b: string
  r?: 1
  from?: string
  t?: number
  p?: string
}

/**
 * The block's map as a bucket keeps it: the Lists document's, and the
 * Library's mark. A container's handle keeps its document alive until it
 * goes, and a finalizer lets it go only once the event loop turns, so each
 * one is let go as soon as it's written, as the app would.
 */
export function writeBucketBlock(m: Loro.LoroMap, data: BlockData, filed: boolean): void {
  for (const [k, v] of Object.entries(record(data.row, true))) m.set(k, v)
  if (data.tags.length > 0) {
    const tags = m.ensureMergeableMap('tags')
    for (const id of data.tags) tags.set(id, true)
    tags.free()
  }
  if (data.fields.size > 0) {
    const fields = m.ensureMergeableMap('fields')
    for (const [k, f] of data.fields) fields.set(k, f as unknown as Loro.Value)
    fields.free()
  }
  if (data.hidden.length > 0) m.set('hidden', data.hidden)
  if (filed) m.set('lib', 1)
}

// --- the settings -----------------------------------------------------------------

/** Each settings table, its key's columns, and the column naming the block it belongs to. */
export const SETTINGS: Array<[table: string, key: string[], owner: string | null]> = [
  ['property_definitions', ['id'], 'id'],
  ['tag_properties', ['tag', 'property_id'], 'tag'],
  ['tag_colors', ['tag_id'], 'tag_id'],
  ['tag_extends', ['tag_id', 'parent_id'], 'tag_id'],
  ['tag_tasks', ['tag_id'], 'tag_id'],
  ['tag_clippings', ['tag_id'], 'tag_id'],
  ['tag_children', ['tag_id'], 'tag_id'],
  ['block_search_queries', ['block_id'], 'block_id'],
  ['block_trails', ['block_id'], 'block_id'],
  ['block_views', ['block_id'], 'block_id'],
  ['trash', ['block_id'], 'block_id'],
  ['org_preamble', ['id'], null],
]

export interface SettingsRow {
  table: string
  /** The block it belongs to, by id; ROOTS for the workspace's. */
  owner: string
  /** Its key's values; the owner's at `ownerAt`, which a copy replaces. */
  key: string[]
  ownerAt: number
  value: Record<string, unknown>
}

/** A settings table's row as a bucket keeps it. */
export function settingsRow(table: string, row: Record<string, unknown>, tagIds: Map<string, string>): SettingsRow {
  const [, key, ownerCol] = present(SETTINGS.find(s => s[0] === table))
  const value: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) if (!key.includes(k) && v !== null) value[k] = v
  // tag_properties names its tag; the bucket keeps tags by id.
  let owner = ownerCol === null ? ROOTS : String(row[ownerCol])
  if (table === 'tag_properties') owner = tagIds.get(owner) ?? `name:${owner}`
  const keys = key.map(c => String(row[c]))
  const ownerAt = ownerCol === null ? -1 : key.indexOf(ownerCol)
  if (ownerAt >= 0) keys[ownerAt] = owner
  return { table, owner, key: keys, ownerAt, value }
}

/** The settings rows by the block they belong to; the workspace's under ROOTS. */
function settingsByOwner(db: Database, reader: IndexReader): Map<string, SettingsRow[]> {
  const out = new Map<string, SettingsRow[]>()
  for (const [table] of SETTINGS) {
    for (const row of db.prepare(`SELECT * FROM ${table}`).iterate() as Iterable<Record<string, unknown>>) {
      const r = settingsRow(table, row, reader.tagIds)
      let rows = out.get(r.owner)
      if (rows === undefined) out.set(r.owner, (rows = []))
      rows.push(r)
    }
  }
  return out
}

// --- building ---------------------------------------------------------------------

export interface BucketInfo {
  bucket: number
  blocks: number
  /** Entries in its lists. */
  entries: number
  lists: number
  snapshot: number
  snapshotZstd: number
  shallow: number
  buildMs: number
  /** A block it holds, for the first write after a load. */
  sample: string | null
}

export interface BuiltBuckets {
  n: number
  copies: number
  blocks: number
  buckets: BucketInfo[]
  buildMs: number
}

/**
 * Every bucket of the index grown `copies` times, built one at a time with
 * peer 1, as a first open of today's workspace would build them, each
 * written to `<out>/<bucket>.snapshot` and let go before the next.
 */
export function buildBuckets(db: Database, n: number, copies: number, out: string): BuiltBuckets {
  const start = performance.now()
  const growth = new Growth(db, copies)
  const reader = new IndexReader(db)
  const ids = db.prepare('SELECT id FROM blocks ORDER BY rowid').pluck().all() as string[]
  const filed = new Set(db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck().all(LIBRARY_BLOCK_ID) as string[])
  const children = db.prepare('SELECT block_id, is_reference FROM placements WHERE parent_id = ? ORDER BY position')
  const roots = db.prepare('SELECT block_id, is_reference FROM placements WHERE parent_id IS NULL ORDER BY position').all() as ChildRow[]
  const settings = settingsByOwner(db, reader)

  // Each bucket's blocks, as copy × ids.length + row.
  const members: number[][] = Array.from({ length: n }, () => [])
  for (let k = 0; k < copies; k++) {
    for (let i = 0; i < ids.length; i++) {
      if (k > 0 && growth.shared.has(present(ids[i]))) continue
      present(members[bucketOf(growth.id(k, present(ids[i])), n)]).push(k * ids.length + i)
    }
  }

  /** A parent's entries: a shared parent holds its own children, then each copy's. */
  const entriesOf = (rows: ChildRow[], k: number, shared: boolean): Entry[] => {
    const out: Entry[] = []
    const push = (row: ChildRow, kk: number) => out.push(row.is_reference ? { b: growth.id(kk, row.block_id), r: 1 } : { b: growth.id(kk, row.block_id) })
    if (shared) {
      for (let kk = 0; kk < copies; kk++) for (const row of rows) if (kk === 0 || !growth.shared.has(row.block_id)) push(row, kk)
    } else for (const row of rows) push(row, k)
    return out
  }
  const writeSettings = (doc: Loro.LoroDoc, owner: string, k: number) => {
    const rows = settings.get(owner)
    if (rows === undefined) return
    if (k > 0 && (owner === ROOTS || growth.shared.has(owner))) return
    for (const row of rows) {
      const key = [...row.key]
      if (row.ownerAt >= 0) key[row.ownerAt] = growth.id(k, owner)
      const map = doc.getMap(row.table)
      map.set(key.join('/'), row.value as Loro.Value)
      map.free()
    }
  }

  const rootBucket = bucketOf(ROOTS, n)
  const buckets: BucketInfo[] = []
  for (let b = 0; b < n; b++) {
    const t0 = performance.now()
    const doc = new loro.LoroDoc()
    doc.setPeerId(1)
    const blocks = doc.getMap('blocks')
    const lists = doc.getMap('lists')
    let entries = 0
    let listCount = 0
    const addList = (parent: string, list: Entry[]) => {
      if (list.length === 0) return
      const l = lists.ensureMergeableMovableList(parent)
      for (const e of list) l.push(e as unknown as Loro.Value)
      l.free()
      entries += list.length
      listCount++
    }
    let sample: string | null = null
    for (const m of present(members[b])) {
      const k = Math.floor(m / ids.length)
      const id = present(ids[m % ids.length])
      const data = growth.block(k, present(reader.block(id)))
      // The detached map's handle keeps the document alive once attached.
      const detached = new loro.LoroMap()
      const map = blocks.setContainer(data.row.id, detached)
      detached.free()
      writeBucketBlock(map, data, filed.has(id))
      map.free()
      sample ??= data.row.id
      if (id !== LIBRARY_BLOCK_ID) addList(data.row.id, entriesOf(children.all(id) as ChildRow[], k, growth.shared.has(id)))
      writeSettings(doc, id, k)
    }
    if (b === rootBucket) {
      addList(ROOTS, entriesOf(roots, 0, true))
      writeSettings(doc, ROOTS, 0)
    }
    doc.commit()
    const snapshot = doc.export({ mode: 'snapshot' })
    const shallow = doc.export({ mode: 'shallow-snapshot', frontiers: doc.frontiers() })
    writeFileSync(join(out, `${b}.snapshot`), snapshot)
    blocks.free()
    lists.free()
    doc.free()
    buckets.push({
      bucket: b,
      blocks: present(members[b]).length,
      entries,
      lists: listCount,
      snapshot: snapshot.byteLength,
      snapshotZstd: zstdCompressSync(snapshot).byteLength,
      shallow: shallow.byteLength,
      buildMs: performance.now() - t0,
      sample,
    })
  }
  return { n, copies, blocks: members.reduce((s, m) => s + m.length, 0), buckets, buildMs: performance.now() - start }
}

interface ChildRow {
  block_id: string
  is_reference: number
}

// --- what the bucket report reads back from each run's file ------------------------

export interface Runs {
  buckets: BucketInfo[]
  loads: Array<{ loads: Array<Record<string, number>>; memory: { perBucket: { wasm: number } } }>
  every: { totalMs: number; memory: { end: { wasm: number } } }
  electronEvery: { totalMs: number }
}
export interface WriteRow { gesture: string; warmth: string; buckets: unknown[]; bytes: number; readMs: number; loadMs: number; opsMs: number; commitMs: number }
interface Spread { median: number; p95: number; p99: number; max: number; total: number }
export interface Day { crdtMs: Spread; buckets: number; updates: number; bytes: number; memory: { wasm: number } }
export interface Take { totalMs: number; compactMs: number; loadMs: number; importMs: number; memory: { end: { wasm: number } } }
interface Taken { ms: number; buckets: number }
interface Repairs { found: { movedTwoWays: number; cycles: number; texts: number }; written: number; ms: number }
export interface Merge { macTakes: Taken; phoneTakes: Taken; repairs: { mac: Repairs; phone: Repairs }; differ: number; changedBuckets: number }

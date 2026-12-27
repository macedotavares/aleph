// EA7's writes on the buckets (docs/plans/ea7-the-crdt-measured.md, The
// buckets): a device's buckets, loaded as its writes reach them and kept in
// a cache; the translator, which turns what a write changed in the index
// (EA6's triggers, read raw) into operations in the buckets it touches; and
// the gestures, made through the main process's services as the window's
// calls make them.

import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Database, Statement } from 'better-sqlite3'
import { generateKeyBetween, LIBRARY_BLOCK_ID, present, TAGS_BLOCK_ID } from '@aleph/shared'
import type * as Loro from 'loro-crdt'
import { ChangeSets } from '../../electron/main/change-sets.js'
import { getOrCreateToday } from '../../electron/main/services/calendar-dates.js'
import { addTag, removeTag } from '../../electron/main/services/tag-edits.js'
import { createBlock, updateBlock } from '../../electron/main/services/block-edits.js'
import type { Ctx } from '../../electron/main/services/context.js'
import { pasteRows } from '../../electron/main/services/paste-rows.js'
import { movePlacement } from '../../electron/main/services/placement-edits.js'
import { positionAfterLast } from '../../electron/main/services/positions.js'
import { fileCapture } from '../../electron/main/services/quick-capture.js'
import { isBlockTrashed, restoreBlock, trashBlock } from '../../electron/main/services/trash.js'
import { bucketOf, ROOTS, SETTINGS, settingsRow, type Entry } from './buckets.js'
import { IndexReader, loro, record, type BlockData } from './documents.js'
import { tempFolder } from './temp.js'
import { setTaskState } from '../../electron/main/services/task-state.js'

const now = () => performance.now()

// --- a device's buckets -------------------------------------------------------------

/**
 * A device's buckets: each loaded from its snapshot and the updates since,
 * kept in a cache. A bucket that leaves the cache with `compactAt` updates
 * or more has them folded into a snapshot of its own, in the device's
 * folder, so a cold load replays few.
 */
export class BucketStore {
  private readonly cache = new Map<number, Loro.LoroDoc>()
  /** Each bucket's updates since its snapshot: this device's own, and those it took. */
  readonly updates = new Map<number, Uint8Array[]>()
  /** The buckets whose snapshot is the device's own, in `own`. */
  private readonly compacted = new Set<number>()
  private readonly own = tempFolder('aleph-device-')
  loads = 0
  loadMs = 0
  /** Where the loads' time went: the file, the snapshot, the updates replayed after it. */
  readonly split = { read: 0, snapshot: 0, replay: 0, replayed: 0 }
  compactions = 0
  compactMs = 0

  constructor(
    readonly dir: string,
    readonly n: number,
    readonly peer: number,
    /** The buckets kept loaded between writes. */
    readonly cap: number,
    readonly compactAt = 8,
  ) {}

  /** A bucket, loaded when it isn't in the cache. */
  doc(b: number): Loro.LoroDoc {
    const hit = this.cache.get(b)
    if (hit !== undefined) {
      this.cache.delete(b)
      this.cache.set(b, hit)
      return hit
    }
    const start = now()
    const bytes = readFileSync(join(this.compacted.has(b) ? this.own : this.dir, `${b}.snapshot`))
    const read = now()
    const doc = loro.LoroDoc.fromSnapshot(bytes)
    const loaded = now()
    const pending = this.updates.get(b)
    if (pending !== undefined) doc.importBatch(pending)
    this.split.read += read - start
    this.split.snapshot += loaded - read
    this.split.replay += now() - loaded
    this.split.replayed += pending?.length ?? 0
    doc.setPeerId(this.peer)
    this.loadMs += now() - start
    this.loads++
    this.cache.set(b, doc)
    return doc
  }

  /** A bucket leaving the cache, its updates folded into its snapshot when they're many. */
  private evict(b: number, doc: Loro.LoroDoc): void {
    if ((this.updates.get(b)?.length ?? 0) >= this.compactAt) {
      const start = now()
      writeFileSync(join(this.own, `${b}.snapshot`), doc.export({ mode: 'snapshot' }))
      this.compacted.add(b)
      this.updates.delete(b)
      this.compactMs += now() - start
      this.compactions++
    }
    doc.free()
  }

  /** A bucket's update, kept as what this device holds beyond its snapshot. */
  keep(b: number, update: Uint8Array): void {
    let list = this.updates.get(b)
    if (list === undefined) this.updates.set(b, (list = []))
    list.push(update)
  }

  /** The least recently used buckets go, down to the cache's size. */
  trim(): void {
    for (const [b, doc] of this.cache) {
      if (this.cache.size <= this.cap) break
      this.cache.delete(b)
      this.evict(b, doc)
    }
  }

  /** Every bucket goes: the next write finds them cold. */
  drop(): void {
    for (const [b, doc] of this.cache) this.evict(b, doc)
    this.cache.clear()
  }

  get cached(): number {
    return this.cache.size
  }
}

// --- the translator -----------------------------------------------------------------

export interface WriteCost {
  /** The buckets the write changed. */
  buckets: number[]
  /** Of those, the ones loaded for it. */
  loaded: number
  readMs: number
  loadMs: number
  opsMs: number
  commitMs: number
  bytes: number
  updates: Array<[bucket: number, update: Uint8Array]>
}

type Raw = Map<string, Set<string>>

/**
 * Turns the rows a write changed into its buckets' operations: each block,
 * list and settings row the triggers name is read again from the index and
 * set in its bucket where it differs. A block that left one list and joined
 * another in the same write was moved, and its new entry names where it came
 * from. A block the index doesn't hold (a copy's, in a grown million) is
 * another device's, and its entries are left as they are.
 */
export class Translator {
  readonly changes: ChangeSets
  private readonly reader: IndexReader
  private readonly isBlock: Statement
  private readonly children: Statement
  private readonly roots: Statement
  private readonly filed: Statement
  private readonly holder: Statement
  private readonly tagNamed: Statement
  private readonly known = new Map<string, boolean>()
  /** The blocks whose text this device set, for the merges' repairs. */
  readonly texts = new Set<string>()
  /** The blocks this device moved between lists, by its last move: where from, where to, when. */
  readonly moves = new Map<string, Required<Pick<Entry, 'from' | 't' | 'p'>> & { to: string }>()

  constructor(
    private readonly db: Database,
    private readonly store: BucketStore,
    /** Who the moves' entries name. */
    private readonly peerName: string,
  ) {
    this.changes = new ChangeSets(db)
    this.changes.install()
    // The change sets name a value's field row whenever any of its columns
    // changes, and a node's rename rewrites the text the index keeps beside
    // each value that names it: 585 rows for one word typed into an option at
    // 100,000 blocks. A bucket keeps a node's value by its id, so the field
    // rows it needs are the ones whose node, order or own text changed.
    db.exec(`CREATE TEMP TABLE IF NOT EXISTS crdt_values (id TEXT PRIMARY KEY) WITHOUT ROWID;
      CREATE TEMP TRIGGER IF NOT EXISTS crdt_values_insert AFTER INSERT ON main.block_property_values
        BEGIN INSERT OR IGNORE INTO crdt_values VALUES (new.property_id); END;
      CREATE TEMP TRIGGER IF NOT EXISTS crdt_values_delete AFTER DELETE ON main.block_property_values
        BEGIN INSERT OR IGNORE INTO crdt_values VALUES (old.property_id); END;
      CREATE TEMP TRIGGER IF NOT EXISTS crdt_values_update AFTER UPDATE ON main.block_property_values
        WHEN old.property_id IS NOT new.property_id OR old.ref_block_id IS NOT new.ref_block_id
          OR old.position IS NOT new.position OR (new.ref_block_id IS NULL AND old.value IS NOT new.value)
        BEGIN INSERT OR IGNORE INTO crdt_values VALUES (old.property_id); INSERT OR IGNORE INTO crdt_values VALUES (new.property_id); END;`)
    this.reader = new IndexReader(db)
    this.isBlock = db.prepare('SELECT 1 FROM blocks WHERE id = ? UNION ALL SELECT 1 FROM trash WHERE block_id = ? LIMIT 1')
    this.children = db.prepare('SELECT block_id, is_reference FROM placements WHERE parent_id = ? ORDER BY position')
    this.roots = db.prepare('SELECT block_id, is_reference FROM placements WHERE parent_id IS NULL ORDER BY position')
    this.filed = db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?')
    this.holder = db.prepare('SELECT block_id FROM block_properties WHERE id = ?')
    this.tagNamed = db.prepare('SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?')
  }

  /** What the triggers recorded since the last call, by kind, and forgotten; `value` from the buckets' own trigger. */
  private raw(): Raw {
    const rows = (this.db.prepare(`SELECT kind, id FROM temp.change_set WHERE kind != 'value'`).raw().all() as Array<[string, string]>).concat(
      (this.db.prepare('SELECT id FROM temp.crdt_values').pluck().all() as string[]).map(id => ['value', id] as [string, string]),
    )
    this.db.prepare('DELETE FROM temp.change_set').run()
    this.db.prepare('DELETE FROM temp.crdt_values').run()
    const raw: Raw = new Map()
    for (const [kind, id] of rows) {
      let ids = raw.get(kind)
      if (ids === undefined) raw.set(kind, (ids = new Set()))
      ids.add(id)
    }
    return raw
  }

  private isKnown(id: string): boolean {
    let k = this.known.get(id)
    if (k === undefined) this.known.set(id, (k = this.isBlock.get(id, id) !== undefined))
    return k
  }

  private tagId(name: string): string {
    const id = this.reader.tagIds.get(name) ?? (this.tagNamed.pluck().get(TAGS_BLOCK_ID, name) as string | undefined)
    if (id !== undefined) this.reader.tagIds.set(name, id)
    return id ?? `name:${name}`
  }

  /** The writes since the last call, as operations in the buckets they touch, committed. */
  translate(): WriteCost {
    const raw = this.raw()
    const get = (kind: string) => raw.get(kind) ?? new Set<string>()

    // The reads: what the writes left in the index, by id.
    const t0 = now()
    const blocks = new Set([...get('block'), ...get('tags'), ...get('fields'), ...get('place')])
    for (const field of get('value')) {
      const h = this.holder.pluck().get(field) as string | undefined
      if (h !== undefined) blocks.add(h)
    }
    for (const id of blocks) this.known.delete(id)
    const data = new Map<string, BlockData | null>()
    for (const id of blocks) data.set(id, this.reader.block(id))
    const filed = new Map<string, boolean>()
    for (const id of get('place')) filed.set(id, this.filed.get(id, LIBRARY_BLOCK_ID) !== undefined)
    const lists = new Map<string, Entry[]>()
    for (const parent of get('list')) {
      if (parent === LIBRARY_BLOCK_ID) continue
      const rows = (parent === ROOTS ? this.roots.all() : this.children.all(parent)) as Array<{ block_id: string; is_reference: number }>
      lists.set(parent, rows.map(r => (r.is_reference ? { b: r.block_id, r: 1 } : { b: r.block_id })))
    }
    const settings = this.readSettings(raw)
    const readMs = now() - t0

    // The operations.
    const loadBefore = this.store.loadMs
    const loadsBefore = this.store.loads
    const t1 = now()
    const touched = new Map<number, { doc: Loro.LoroDoc; from: Loro.VersionVector; frontiers: Loro.OpId[] }>()
    const docFor = (id: string) => {
      const b = bucketOf(id, this.store.n)
      let t = touched.get(b)
      if (t === undefined) {
        const doc = this.store.doc(b)
        touched.set(b, (t = { doc, from: doc.oplogVersion(), frontiers: doc.oplogFrontiers() }))
      }
      return t.doc
    }
    for (const [id, d] of data) if (reconcileBlock(docFor(id), id, d, filed.get(id))) this.texts.add(id)
    this.reconcileLists(lists, docFor)
    for (const [owner, rows] of settings) reconcileSettings(docFor(owner), owner, rows)
    const opsMs = now() - t1 - (this.store.loadMs - loadBefore)

    // The commits, and what each bucket sends.
    const t2 = now()
    const updates: Array<[number, Uint8Array]> = []
    for (const [b, t] of touched) {
      t.doc.commit()
      if (t.doc.cmpFrontiers(t.frontiers, t.doc.oplogFrontiers()) !== 0) {
        const update = t.doc.export({ mode: 'update', from: t.from })
        this.store.keep(b, update)
        updates.push([b, update])
      }
      t.from.free()
    }
    const commitMs = now() - t2
    this.store.trim()
    return {
      buckets: updates.map(([b]) => b),
      loaded: this.store.loads - loadsBefore,
      readMs,
      loadMs: this.store.loadMs - loadBefore,
      opsMs,
      commitMs,
      bytes: updates.reduce((s, [, u]) => s + u.byteLength, 0),
      updates,
    }
  }

  /** The settings rows the writes named, by the block they belong to, each table's rows whole. */
  private readSettings(raw: Raw): Map<string, Map<string, SettingsRows>> {
    const out = new Map<string, Map<string, SettingsRows>>()
    const add = (table: string, owner: string, rows: Array<Record<string, unknown>>) => {
      let byTable = out.get(owner)
      if (byTable === undefined) out.set(owner, (byTable = new Map<string, SettingsRows>()))
      byTable.set(table, rows.map(r => settingsRow(table, r, this.reader.tagIds)))
    }
    const by = (table: string, col: string, id: string) => this.db.prepare(`SELECT * FROM ${table} WHERE ${col} = ?`).all(id) as Array<Record<string, unknown>>
    for (const id of raw.get('definition') ?? []) add('property_definitions', id, by('property_definitions', 'id', id))
    for (const id of raw.get('trash') ?? []) add('trash', id, by('trash', 'block_id', id))
    for (const id of raw.get('query') ?? []) {
      add('block_search_queries', id, by('block_search_queries', 'block_id', id))
      add('block_trails', id, by('block_trails', 'block_id', id))
    }
    for (const id of raw.get('list') ?? []) if (id !== ROOTS) add('block_views', id, by('block_views', 'block_id', id))
    for (const name of raw.get('tagSchema') ?? []) add('tag_properties', this.tagId(name), by('tag_properties', 'tag', name))
    for (const id of raw.get('tagBlock') ?? []) {
      add('tag_extends', id, by('tag_extends', 'tag_id', id))
      add('tag_tasks', id, by('tag_tasks', 'tag_id', id))
    }
    if (raw.has('global')) {
      // A tag's colour, clippings mark or children's tag: small tables, read whole.
      for (const table of ['tag_colors', 'tag_clippings', 'tag_children']) {
        const byOwner = new Map<string, Array<Record<string, unknown>>>()
        for (const r of this.db.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>) {
          const owner = String(r['tag_id'])
          byOwner.set(owner, [...(byOwner.get(owner) ?? []), r])
        }
        for (const [owner, rows] of byOwner) add(table, owner, rows)
      }
    }
    return out
  }

  /**
   * Each named list set to the index's children, its other devices' entries
   * left where they are. A block taken out of one list and put in another by
   * this write is a move: its new entry names the parent it left.
   */
  private reconcileLists(lists: Map<string, Entry[]>, docFor: (id: string) => Loro.LoroDoc): void {
    const plans: Array<{ parent: string; list: Loro.LoroMovableList; target: Entry[] }> = []
    const left = new Map<string, string>()
    for (const [parent, target] of lists) {
      const doc = docFor(parent)
      const all = doc.getMap('lists')
      const list = (all.get(parent) as Loro.LoroMovableList | undefined) ?? (target.length > 0 ? all.ensureMergeableMovableList(parent) : undefined)
      all.free()
      if (list === undefined) continue
      const want = new Set(target.map(e => e.b))
      for (const e of list.toArray() as unknown as Entry[]) if (this.isKnown(e.b) && !want.has(e.b)) left.set(e.b, parent)
      plans.push({ parent, list, target })
    }
    const stamp = { t: Date.now(), p: this.peerName }
    for (const { parent, list, target } of plans) {
      setList(list, target, b => this.isKnown(b), b => {
        const from = left.get(b)
        if (from === undefined) return null
        this.moves.set(b, { from, to: parent, ...stamp })
        return { from, ...stamp }
      })
      list.free()
    }
  }
}

/** A map's keys: Loro types them `any[]`, and a map's keys are strings. */
const keysOf = (map: Loro.LoroMap): string[] => map.keys() as string[]

type SettingsRows = Array<ReturnType<typeof settingsRow>>

/** The block's map set to what the index holds; null for a block gone for good. Whether its text changed. */
function reconcileBlock(doc: Loro.LoroDoc, id: string, data: BlockData | null, filed: boolean | undefined): boolean {
  const blocks = doc.getMap('blocks')
  const had = blocks.get(id) as Loro.LoroMap | undefined
  if (data === null) {
    if (had !== undefined) {
      had.free()
      blocks.delete(id)
    }
    blocks.free()
    return false
  }
  let m = had
  if (m === undefined) {
    // The detached map's handle keeps the document alive once attached.
    const detached = new loro.LoroMap()
    m = blocks.setContainer(id, detached)
    detached.free()
  }
  blocks.free()
  const want: Record<string, unknown> = record(data.row, true)
  for (const k of keysOf(m)) {
    if (k === 'tags' || k === 'fields' || k === 'hidden') continue
    if (k === 'lib' ? filed === false : !(k in want)) m.delete(k)
  }
  if (filed === true && m.get('lib') === undefined) m.set('lib', 1)
  const text = m.get('text') !== want['text']
  for (const [k, v] of Object.entries(want)) if (m.get(k) !== v) m.set(k, v as Loro.Value)

  const tags = m.get('tags') as Loro.LoroMap | undefined
  if (tags !== undefined || data.tags.length > 0) {
    const t = tags ?? m.ensureMergeableMap('tags')
    const wantTags = new Set(data.tags)
    for (const k of keysOf(t)) if (!wantTags.has(k)) t.delete(k)
    for (const k of wantTags) if (t.get(k) === undefined) t.set(k, true)
    t.free()
  }
  const fields = m.get('fields') as Loro.LoroMap | undefined
  if (fields !== undefined || data.fields.size > 0) {
    const f = fields ?? m.ensureMergeableMap('fields')
    for (const k of keysOf(f)) if (!data.fields.has(k)) f.delete(k)
    for (const [k, v] of data.fields) if (JSON.stringify(f.get(k)) !== JSON.stringify(v)) f.set(k, v as unknown as Loro.Value)
    f.free()
  }
  const hidden = m.get('hidden')
  if (data.hidden.length > 0) {
    if (JSON.stringify(hidden) !== JSON.stringify(data.hidden)) m.set('hidden', data.hidden)
  } else if (hidden !== undefined) m.delete('hidden')
  m.free()
  return text
}

/**
 * A movable list set to `target`, in order, among the entries `known` leaves
 * out, which keep their places. A new entry takes what `moved` gives it.
 */
function setList(list: Loro.LoroMovableList, target: Entry[], known: (b: string) => boolean, moved: (b: string) => Partial<Entry> | null): void {
  const want = new Set(target.map(e => e.b))
  const cur = list.toArray() as unknown as Entry[]
  for (let i = cur.length - 1; i >= 0; i--) {
    if (known(present(cur[i]).b) && !want.has(present(cur[i]).b)) {
      list.delete(i, 1)
      cur.splice(i, 1)
    }
  }
  let prev = -1
  for (const e of target) {
    const j = cur.findIndex(c => c.b === e.b)
    if (j === -1) {
      const entry: Entry = { ...e, ...moved(e.b) }
      list.insert(prev + 1, entry as unknown as Loro.Value)
      cur.splice(prev + 1, 0, entry)
      prev++
      continue
    }
    if (j > prev) {
      // In order. A known entry between `prev` and it is one the target puts later.
      if ((present(cur[j]).r ?? 0) !== (e.r ?? 0)) {
        const entry: Entry = { ...present(cur[j]), ...(e.r ? { r: 1 } : {}) }
        if (!e.r) delete entry.r
        list.set(j, entry as unknown as Loro.Value)
        cur[j] = entry
      }
      prev = j
      continue
    }
    // Before the previous entry: moved down to just after it.
    list.move(j, prev)
    const [moving] = cur.splice(j, 1)
    cur.splice(prev, 0, present(moving))
  }
}

/** A block's settings rows set to what the index holds, table by table. */
function reconcileSettings(doc: Loro.LoroDoc, owner: string, byTable: Map<string, SettingsRows>): void {
  for (const [table, rows] of byTable) {
    const [, key] = present(SETTINGS.find(s => s[0] === table))
    const map = doc.getMap(table)
    const want = new Map(rows.map(r => [r.key.join('/'), r.value]))
    if (key.length === 1) {
      const have = map.get(owner)
      const v = want.get(owner)
      if (v === undefined) {
        if (have !== undefined) map.delete(owner)
      } else if (JSON.stringify(have) !== JSON.stringify(v)) map.set(owner, v as Loro.Value)
    } else {
      for (const k of keysOf(map)) if (k.startsWith(`${owner}/`) && !want.has(k)) map.delete(k)
      for (const [k, v] of want) if (JSON.stringify(map.get(k)) !== JSON.stringify(v)) map.set(k, v as Loro.Value)
    }
    map.free()
  }
}

// --- the gestures -------------------------------------------------------------------

export const GESTURES = ['enter', 'type', 'tab', 'shiftTab', 'tick', 'tag', 'paste', 'drag', 'delete', 'restore', 'undo', 'redo', 'capture'] as const
export type Gesture = (typeof GESTURES)[number]

/** A heavy day's mix (the plan's step 4): 5,000 writes. */
export const DAY: Array<[Gesture, number]> = [
  ['enter', 600],
  ['type', 3000],
  ['tab', 150],
  ['shiftTab', 150],
  ['tick', 200],
  ['tag', 200],
  ['drag', 100],
  ['delete', 50],
  ['restore', 50],
  ['capture', 100],
  ['undo', 200],
  ['redo', 200],
]

/** A seeded generator, so a day's writes are the same on every run. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Place {
  id: string
  position: string
}

/**
 * The probe's writing gestures, made through the services on today's day,
 * as the window's calls make them: rows made at its end and typed into,
 * indented under the row above and back, ticked, tagged, dragged to another
 * page, deleted and restored, a capture filed; undo and redo take back and
 * make again the last gesture that has an inverse.
 */
export class Gestures {
  readonly ctx: Ctx
  readonly today: string
  private readonly random: () => number
  /** The rows made today, in order, with their text. */
  private readonly rows: Array<{ id: string; text: string }> = []
  private readonly trashed: string[] = []
  private readonly todos: string[]
  private readonly tags = ['tarefa', 'bug', 'improvement', 'feature']
  private readonly pages: string[]
  private readonly others: string[]
  private undone: { undo: () => void; redo: () => void } | null = null
  private last: { undo: () => void; redo: () => void } | null = null
  private word = 0

  constructor(db: Database, seed: number) {
    this.ctx = { db, requestOrgSync: () => {} }
    this.random = rng(seed)
    this.today = getOrCreateToday(this.ctx).dayId
    this.todos = db.prepare(`SELECT id FROM blocks WHERE task_state = 'todo' AND id NOT IN (SELECT block_id FROM trash) ORDER BY rowid`).pluck().all() as string[]
    // Pages a row is dragged to: nodes with a few rows under them, outside the anchors.
    this.pages = db
      .prepare(
        `SELECT parent_id FROM placements WHERE parent_id NOT LIKE '00000000-0000-0000-0000-0000000000%'
         GROUP BY parent_id HAVING COUNT(*) BETWEEN 5 AND 40 ORDER BY parent_id LIMIT 500`,
      )
      .pluck()
      .all() as string[]
    // Rows typed into that weren't made today: anywhere in the outline.
    this.others = db.prepare(`SELECT id FROM blocks WHERE kind IS NULL AND content != '' ORDER BY rowid`).pluck().all() as string[]
  }

  private pick<T>(xs: T[]): T {
    return xs[Math.floor(this.random() * xs.length)] as T
  }

  private placeUnder(blockId: string, parentId: string): Place {
    return this.ctx.db.prepare('SELECT id, position FROM placements WHERE block_id = ? AND parent_id = ?').get(blockId, parentId) as Place
  }

  private placeOf(blockId: string): Place & { parent_id: string } {
    return this.ctx.db.prepare('SELECT id, position, parent_id FROM placements WHERE block_id = ? AND parent_id != ? ORDER BY rowid LIMIT 1').get(blockId, LIBRARY_BLOCK_ID) as Place & { parent_id: string }
  }

  private childrenOf(parentId: string): Array<Place & { block_id: string }> {
    return this.ctx.db.prepare('SELECT id, position, block_id FROM placements WHERE parent_id = ? ORDER BY position').all(parentId) as Array<Place & { block_id: string }>
  }

  /** A row made today and still in the outline under the day itself. */
  private dayRow(): { id: string; text: string } | null {
    const under = new Set(this.childrenOf(this.today).map(c => c.block_id))
    const live = this.rows.filter(r => under.has(r.id))
    return live.length === 0 ? null : this.random() < 0.7 ? present(live.at(-1)) : this.pick(live)
  }

  private enter(): void {
    const made = createBlock(this.ctx, '', null, this.today, positionAfterLast(this.ctx.db, this.today))
    const row = { id: made.block.id, text: '' }
    this.rows.push(row)
    this.last = { undo: () => { trashBlock(this.ctx, row.id) }, redo: () => restoreBlock(this.ctx, row.id) }
  }

  private type(): void {
    const own = this.rows.length > 0 && this.random() < 0.8
    const row = own ? (this.random() < 0.8 ? present(this.rows.at(-1)) : this.pick(this.rows)) : null
    const id = row?.id ?? this.pick(this.others)
    const before = row?.text ?? (this.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string)
    const after = `${before}${before === '' ? '' : ' '}word${++this.word}`
    updateBlock(this.ctx, id, after, null)
    if (row !== null) row.text = after
    this.last = {
      undo: () => updateBlock(this.ctx, id, before, null),
      redo: () => updateBlock(this.ctx, id, after, null),
    }
  }

  /** Under the row above it, at the end of that row's children. */
  private tab(): boolean {
    const kids = this.childrenOf(this.today)
    const row = this.dayRow()
    if (row === null) return false
    const i = kids.findIndex(k => k.block_id === row.id)
    if (i < 1) return false
    const above = present(kids[i - 1])
    const place = present(kids[i])
    const next = kids[i + 1]?.position ?? null
    const lastUnder = this.childrenOf(above.block_id).at(-1)?.position ?? null
    const into = generateKeyBetween(lastUnder, null)
    movePlacement(this.ctx, place.id, above.block_id, into)
    this.last = {
      undo: () => movePlacement(this.ctx, place.id, this.today, generateKeyBetween(above.position, next)),
      redo: () => movePlacement(this.ctx, place.id, above.block_id, into),
    }
    return true
  }

  /** A row indented under another of today's, out to the day after it. */
  private shiftTab(): boolean {
    for (const parent of this.childrenOf(this.today).reverse()) {
      const kids = this.childrenOf(parent.block_id)
      const row = kids.find(k => this.rows.some(r => r.id === k.block_id))
      if (row === undefined) continue
      const after = this.childrenOf(this.today)
      const at = after.findIndex(k => k.block_id === parent.block_id)
      const pos = generateKeyBetween(parent.position, after[at + 1]?.position ?? null)
      movePlacement(this.ctx, row.id, this.today, pos)
      this.last = {
        undo: () => movePlacement(this.ctx, row.id, parent.block_id, row.position),
        redo: () => movePlacement(this.ctx, row.id, this.today, pos),
      }
      return true
    }
    return false
  }

  private tick(): void {
    const id = this.todos.length > 0 ? present(this.todos.splice(Math.floor(this.random() * this.todos.length), 1)[0]) : this.dayRow()?.id
    if (id === undefined) return
    setTaskState(this.ctx, id, 'done')
    this.last = { undo: () => setTaskState(this.ctx, id, 'todo'), redo: () => setTaskState(this.ctx, id, 'done') }
  }

  private tag(): boolean {
    const row = this.dayRow()
    if (row === null) return false
    const tag = this.pick(this.tags)
    addTag(this.ctx, row.id, tag)
    this.last = { undo: () => removeTag(this.ctx, row.id, tag), redo: () => addTag(this.ctx, row.id, tag) }
    return true
  }

  private paste(): void {
    const made = pasteRows(this.ctx, { target: { kind: 'end', parentId: this.today }, payload: null, text: 'one\ntwo\nthree' })
    for (const r of made.rows) this.rows.push({ id: r.blockId, text: '' })
    this.last = null
  }

  /** A row of today's to the end of another page. */
  private drag(): boolean {
    const row = this.dayRow()
    if (row === null || this.pages.length === 0) return false
    const place = this.placeUnder(row.id, this.today)
    const page = this.pick(this.pages)
    const to = positionAfterLast(this.ctx.db, page)
    movePlacement(this.ctx, place.id, page, to)
    this.last = {
      undo: () => movePlacement(this.ctx, place.id, this.today, place.position),
      redo: () => movePlacement(this.ctx, place.id, page, to),
    }
    return true
  }

  private delete(): boolean {
    const row = this.dayRow()
    if (row === null) return false
    trashBlock(this.ctx, row.id)
    this.trashed.push(row.id)
    this.last = { undo: () => restoreBlock(this.ctx, row.id), redo: () => { trashBlock(this.ctx, row.id) } }
    return true
  }

  private restore(): boolean {
    // An undo may have restored it already.
    let id = this.trashed.pop()
    while (id !== undefined && !isBlockTrashed(this.ctx, id)) id = this.trashed.pop()
    if (id === undefined) return false
    restoreBlock(this.ctx, id)
    this.last = { undo: () => { trashBlock(this.ctx, id) }, redo: () => restoreBlock(this.ctx, id) }
    return true
  }

  private capture(): void {
    const made = fileCapture(this.ctx, { id: randomUUID(), content: `a capture ${++this.word}`, note: '', tags: [], task: null, createdAt: Date.now() })
    if (made !== null) this.rows.push({ id: made.block.id, text: made.block.content })
    this.last = null
  }

  /** One gesture; one that can't be made here makes a row instead, as Enter. */
  run(g: Gesture): Gesture {
    const made = (() => {
      switch (g) {
        case 'enter':
          this.enter()
          return true
        case 'type':
          this.type()
          return true
        case 'tab':
          return this.tab()
        case 'shiftTab':
          return this.shiftTab()
        case 'tick':
          this.tick()
          return true
        case 'tag':
          return this.tag()
        case 'paste':
          this.paste()
          return true
        case 'drag':
          return this.drag()
        case 'delete':
          return this.delete()
        case 'restore':
          return this.restore()
        case 'undo':
          // A step another gesture made stale (its row restored, trashed or
          // moved since) is refused, as the app's history refuses it.
          if (this.last === null) return false
          try {
            this.last.undo()
          } catch {
            this.last = null
            return false
          }
          this.undone = this.last
          this.last = null
          return true
        case 'redo':
          if (this.undone === null) return false
          try {
            this.undone.redo()
          } catch {
            this.undone = null
            return false
          }
          this.last = this.undone
          this.undone = null
          return true
        case 'capture':
          this.capture()
          return true
      }
    })()
    if (made) return g
    this.enter()
    return 'enter'
  }

  /** A day's writes in its mix, shuffled by the seed. */
  day(scale = 1): Gesture[] {
    const out: Gesture[] = []
    for (const [g, count] of DAY) for (let i = 0; i < Math.round(count * scale); i++) out.push(g)
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[out[i], out[j]] = [present(out[j]), present(out[i])]
    }
    return out
  }
}

// The writes into the buckets (EA13, docs/plans/ea13-devices-in-sync.md, §3).
// Once a call has answered the window, the translator reads again from the
// index each record, list and settings row the document's triggers named,
// and sets it in its bucket where it differs: a record's keys, a child list
// brought to the index's order by the fewest moves, inserts and deletes, a
// move between parents a delete and an insert naming where it came from.
// Each bucket it touched commits once, and its update waits in the store's
// outbox for the device's log.
//
// The seed writes through the same functions into empty buckets, so a
// document the session wrote and one seeded from the files hold the same.
//
// What a change names, and the index read in the document's form, is each
// document's own part (D1 of docs/plans/shared-node.md): the workspace's
// (`workspace-reading.ts`), and a shared node's (`../sharing/translate.ts`),
// whose one bucket the same translator writes.

import { createHash } from 'node:crypto'
import type { Database, Statement } from 'better-sqlite3'
import { DOCUMENT_ROOTS, LIBRARY_BLOCK_ID, bucketOf, entryOrigin, type DocumentEntry, type DocumentField, present, now as clockNow } from '@aleph/shared'
import { loro, release, type Loro } from './loro.js'
import { listIn, same } from './doc-read.js'
import { SETTINGS, type BlockRecord, type DocumentReader, type SettingsRow, type SettingsTable } from './reader.js'
import type { BucketStore, Projection } from './store.js'
import type { DocumentChanges } from './triggers.js'
import { KEPT_FROM, KeptLists, type KeptList } from './kept-lists.js'
import type { Shares } from '../db/shared-rows.js'
import { listOf, movedEntry, setList, stretchOf, withWaiting, type Stretch } from './list-set.js'

/**
 * A record's hash, as its projection keeps it: the same read from the index
 * or from the document, which hold its keys in orders of their own.
 */
export function recordHash(rec: BlockRecord): string {
  return createHash('sha1')
    .update(JSON.stringify(inOrder([rec.own, [...rec.tags].sort(), Object.fromEntries(rec.fields)])))
    .digest('base64')
}

/** A value with every object's keys in order. */
function inOrder(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(inOrder)
  if (v === null || typeof v !== 'object') return v
  return Object.fromEntries(
    Object.keys(v)
      .sort()
      .map((k) => [k, inOrder((v as Record<string, unknown>)[k])]),
  )
}

/** Whether `map` holds `key`, its handle let go. */
function holds(map: Loro.LoroMap, key: string): boolean {
  const v = map.get(key)
  release(v)
  return v !== undefined
}

// --- records ------------------------------------------------------------------------

/** A block's record set to what the index holds; null takes it away. */
/** A block's record set to `rec`, key by key where it differs; true when its text was set. */
export function writeRecord(doc: Loro.LoroDoc, id: string, rec: BlockRecord | null): boolean {
  const blocks = doc.getMap('blocks')
  try {
    if (rec === null) {
      if (holds(blocks, id)) blocks.delete(id)
      return false
    }
    // Mergeable: a day two devices make apart is one record (§2).
    const m = blocks.ensureMergeableMap(id)
    let text = false
    try {
      for (const k of m.keys()) {
        if (k === 'tags' || k === 'fields') continue
        if (!(k in rec.own)) {
          m.delete(k)
          if (k === 'text') text = true
        }
      }
      for (const [k, v] of Object.entries(rec.own)) {
        const had = m.get(k)
        if (!same(had, v)) {
          m.set(k, v as Loro.Value)
          if (k === 'text') text = true
        }
      }
      writeTags(m, rec.tags)
      writeFields(m, rec.fields)
    } finally {
      m.free()
    }
    return text
  } finally {
    blocks.free()
  }
}

function writeTags(m: Loro.LoroMap, tags: readonly string[]): void {
  const had = m.get('tags') as Loro.LoroMap | undefined
  if (had === undefined && tags.length === 0) return
  release(had)
  const t = m.ensureMergeableMap('tags')
  try {
    const want = new Set(tags)
    for (const k of t.keys()) if (!want.has(k)) t.delete(k)
    for (const k of tags) if (t.get(k) === undefined) t.set(k, 1)
  } finally {
    t.free()
  }
}

function writeFields(m: Loro.LoroMap, fields: ReadonlyMap<string, DocumentField>): void {
  const had = m.get('fields') as Loro.LoroMap | undefined
  if (had === undefined && fields.size === 0) return
  release(had)
  const f = m.ensureMergeableMap('fields')
  try {
    for (const k of f.keys()) if (!fields.has(k)) f.delete(k)
    for (const [k, v] of fields) if (!same(f.get(k), v)) f.set(k, v as unknown as Loro.Value)
  } finally {
    f.free()
  }
}

// --- settings -----------------------------------------------------------------------

/** The rows of `table` belonging to `owner` set to `rows`. */
export function writeSettings(doc: Loro.LoroDoc, table: SettingsTable, owner: string, rows: readonly SettingsRow[]): void {
  const map = doc.getMap(table.table)
  try {
    const want = new Map(rows.map((r) => [r.key, r.value]))
    if (table.key.length === 1 || table.owner === null) {
      // The owner's row is its one key: the bucket's other keys aren't read,
      // which at a million graph nodes are some 240 a bucket (EA14d, part 5).
      if (!want.has(owner) && map.get(owner) !== undefined) map.delete(owner)
    } else {
      for (const k of map.keys()) if (k.startsWith(`${owner}/`) && !want.has(k)) map.delete(k)
    }
    for (const [k, v] of want) if (!same(map.get(k), v)) map.set(k, v as Loro.Value)
  } finally {
    map.free()
  }
}

// --- the translator -----------------------------------------------------------------

export interface Translated {
  /** The buckets whose state changed. */
  buckets: number[]
  /** The buckets loaded for it. */
  loaded: number
}

/**
 * A take landing in slices (EA15b part 7, docs/plans/ea15-the-budgets.md):
 * the import is in the buckets, and the index has yet to take part of it.
 * A record, list or settings row the index has yet to take reads there as
 * it stood before the import, so what this device wrote to it meanwhile is
 * read against the bucket as it stood before the import too, and written
 * there as an edit made beside the import, which the bucket then merges as
 * it merges another device's. Read against the bucket as it stands, the
 * same write would say this device took back everything the import brought
 * to that record or list.
 */
export interface Beside {
  /** Whether the take has still to write this record, list or settings row (`table`'s, by its owner) into the index. */
  pending(what: 'record' | 'list' | 'settings', id: string, table?: string): boolean
  /** `b` as it stood before the import; null for a bucket the import left as it was. */
  before(b: number): Loro.LoroDoc | null
  /** `b`'s copy from before the import took edits. */
  wrote(b: number): void
  /** A rejoin landing (#1378): the index's value, when the rejoin began, of a name the take has still to write. */
  was?: {
    record(id: string): BlockRecord | null | undefined
    list(parent: string): DocumentEntry[] | undefined
    rows(table: string, owner: string): SettingsRow[] | undefined
  }
  /** A text both sides changed, for the landing's `keepLost`: this device's, and when the other's was made. */
  lost?(id: string, mine: string, theirsAt: number): void
}

/** Where a list is written: its bucket, the bucket's version before this pass, and whether it is the copy from before a take's import. */
interface ListSlot {
  doc: Loro.LoroDoc
  frontiers: Loro.OpId[]
  before: boolean
}

/**
 * A list to write: as it stands (`had`), the stretch the write walks, whether
 * its target holds each block once, and the index's copy it is written from.
 */
interface ListPlan {
  parent: string
  list: Loro.LoroMovableList
  slot: ListSlot
  had: readonly DocumentEntry[]
  stretch: Stretch
  once: boolean
  basis: readonly DocumentEntry[] | null
}

/** What the translator needs of a store: the workspace's 4,096 buckets, or a shared node's one (`BucketStore`). */
type TranslatorStore = Pick<BucketStore, 'n' | 'doc' | 'loads' | 'trim' | 'transaction' | 'keep' | 'project' | 'projection' | 'setOwnText'>

/** A bucket a translate writes: as it stood before, by its version and frontiers, and whether it is the copy from before a take's import. */
interface Touch {
  doc: Loro.LoroDoc
  from: Loro.VersionVector
  frontiers: Loro.OpId[]
  b: number
  before: boolean
}

/**
 * The buckets one translate writes, by slot: a bucket's own under its
 * number, and its copy from before a take's import under `-(b + 1)`, where
 * what the take has still to write into the index is written (`Beside`).
 */
export class Slots {
  readonly touched = new Map<number, Touch>()

  constructor(
    private readonly store: TranslatorStore,
    private readonly beside: Beside | undefined,
  ) {}

  /** The slot `id`'s record, list or settings row (`table`'s) is written in. */
  slotFor(id: string, what: 'record' | 'list' | 'settings', table?: string): number {
    const b = bucketOf(id, this.store.n)
    const before = this.beside !== undefined && this.beside.pending(what, id, table) ? this.beside.before(b) : null
    const slot = before === null ? b : -(b + 1)
    if (!this.touched.has(slot)) {
      const doc = before ?? this.store.doc(b)
      this.touched.set(slot, { doc, from: doc.oplogVersion(), frontiers: doc.oplogFrontiers(), b, before: before !== null })
    }
    return slot
  }

  /** The document `id`'s record, list or settings row is written in. */
  docFor(id: string, what: 'record' | 'list' | 'settings', table?: string): Loro.LoroDoc {
    return present(this.touched.get(this.slotFor(id, what, table))).doc
  }

  at(slot: number): Touch {
    return present(this.touched.get(slot))
  }
}

/** What a part read from the index for one translate: each in the document's form. */
export interface Reading<R> {
  /** The records to write, null for one the document keeps no more. */
  records: Map<string, R | null>
  /** What the document holds of each record once written, as the store keeps it (`BucketStore.project`). */
  projections: Map<string, Projection | null>
  /** Each named list as the index holds it. */
  lists: Map<string, readonly DocumentEntry[]>
  settings: Array<[SettingsTable, string, SettingsRow[]]>
  /** The blocks whose entries stay in the document's lists, though the index lists them not, until an import brings them (#111); null when none waits. */
  waits: ((b: string) => boolean) | null
  /** Whether `list` is the index's own copy of `parent`'s list, holding each block once, which a write walks from (#1978). */
  basis: (parent: string, list: readonly DocumentEntry[]) => boolean
}

/**
 * A document's own part of a translate: what a change names, read from the
 * index in the document's form, and how a record is written. The
 * workspace's reads the whole outline (`workspace-reading.ts`); a shared
 * node's reads its rows (`../sharing/translate.ts`).
 */
export interface TranslatorPart<R> {
  /** What `changes` name, read from the index. A write the part makes itself goes into `slots`' documents. */
  read(changes: DocumentChanges, slots: Slots, beside: Beside | undefined): Reading<R>
  /** `rec` written into `doc` as `id`'s record: whether its text is this device's own now (§5). */
  writeRecord(doc: Loro.LoroDoc, id: string, rec: R | null): boolean
}

export class Translator<R = BlockRecord> {
  /** The long lists as this translator wrote them last (#1955). */
  private readonly kept = new KeptLists()
  /** The long lists its writes walked whole, and those they walked by the stretch where they differ from the index. */
  private readonly walked = { whole: 0, stretch: 0 }
  /** A block's parents. */
  private readonly parents: Statement
  /** Whether the index holds a block. */
  private readonly held: Statement

  constructor(
    private readonly db: Database,
    private readonly store: TranslatorStore,
    private readonly part: TranslatorPart<R>,
    /** Who a move's entry names: this device. */
    private readonly device: string,
    /** When a move's entry says it was made. */
    private readonly now: () => number = clockNow,
  ) {
    this.parents = db.prepare('SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL').pluck()
    this.held = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  }

  /** The long lists this translator's writes walked whole or by their stretch, counted since it began: for tests. */
  walks(): { whole: number; stretch: number } {
    return { ...this.walked }
  }

  /**
   * The changes, read from the index and written into their buckets, each
   * bucket committed once. With `beside`, a take is landing: what it has
   * still to write into the index is written into the bucket as it stood
   * before the import, and merged from there.
   */
  translate(changes: DocumentChanges, beside?: Beside): Translated {
    const loadsBefore = this.store.loads
    const slots = new Slots(this.store, beside)
    const read = this.part.read(changes, slots, beside)
    // A text this device sets is its own until another device is known to have seen it (§5).
    const texted = new Map<number, string[]>()
    for (const [id, rec] of read.records) {
      const slot = slots.slotFor(id, 'record')
      if (!this.part.writeRecord(slots.at(slot).doc, id, rec) || rec === null) continue
      const ids = texted.get(slot)
      if (ids === undefined) texted.set(slot, [id])
      else ids.push(id)
    }
    this.writeLists(read, (parent) => slots.at(slots.slotFor(parent, 'list')))
    for (const [table, owner, rows] of read.settings) writeSettings(slots.docFor(owner, 'settings', table.table), table, owner, rows)
    const changed = this.commit(slots, read.projections, texted, beside)
    this.kept.settle()
    const loaded = this.store.loads - loadsBefore
    this.store.trim()
    return { buckets: changed, loaded }
  }

  /** The commits, and what each bucket keeps: the buckets whose state changed. */
  private commit(
    slots: Slots,
    projections: ReadonlyMap<string, Projection | null>,
    texted: ReadonlyMap<number, string[]>,
    beside: Beside | undefined,
  ): number[] {
    const changed: number[] = []
    const at = this.now()
    this.store.transaction(() => {
      for (const [id, p] of projections) this.store.project(id, p)
      // A bucket's own edits first: its update then holds none of those merged from its copy.
      for (const [slot, t] of [...slots.touched].sort(([, x], [, y]) => Number(x.before) - Number(y.before))) {
        t.doc.commit()
        if (t.doc.cmpFrontiers(t.frontiers, t.doc.oplogFrontiers()) !== 0) {
          const update = t.doc.export({ mode: 'update', from: t.from })
          if (t.before) {
            // Written beside a take's import: the bucket merges it, as it merges another device's.
            this.store.doc(t.b).import(update)
            present(beside).wrote(t.b)
          }
          this.store.keep(t.b, update)
          if (!changed.includes(t.b)) changed.push(t.b)
          const ids = texted.get(slot)
          if (ids !== undefined) {
            // The copy from before an import writes as a peer of its own.
            const peer = t.doc.peerIdStr
            const version = t.doc.oplogVersion()
            const counter = (version.get(peer) ?? 0) - 1
            version.free()
            for (const id of ids) this.store.setOwnText(id, { peer, counter, at })
          }
        }
        t.from.free()
      }
    })
    return changed
  }

  /**
   * Each named list set to the index's children. A block taken out of one
   * list and put in another by these writes was moved: its new entry names
   * the parent it left, when, and this device (EA7, Moves), and the place
   * it continues (`o`, EA13b). Another entry of the block that claims that
   * place too is from before: it is a clone's now, and loses its stamp, so
   * no merge reads the two as one row moved two ways.
   */
  private writeLists(read: Reading<R>, slotOf: (id: string) => ListSlot): void {
    this.kept.begin()
    const left = new Map<string, { parent: string; origin: string }>()
    const plans = this.listPlans(read, slotOf, left)
    const stamp = { t: this.now(), p: this.device }
    const moved = new Map<string, { to: string; origin: string }>()
    for (const { parent, list, slot, had, stretch, once, basis } of plans) {
      try {
        const set = setList(
          list,
          stretch.target,
          (b) => {
            const from = left.get(b)
            if (from === undefined) return null
            moved.set(b, { to: parent, origin: from.origin })
            return movedEntry(from, stamp)
          },
          stretch.had,
          stretch.start,
        )
        const written = stretch.start === 0 && stretch.after === 0 ? set : had.slice(0, stretch.start).concat(set, had.slice(had.length - stretch.after))
        // A block twice in the list or the target leaves no stretch to walk: such a list is read again.
        this.kept.wrote(parent, slot.doc, slot.before || !once || list.length !== written.length ? null : written, basis)
      } finally {
        list.free()
      }
    }
    for (const [b, { to, origin }] of moved) {
      for (const parent of this.parents.all(b) as string[]) {
        if (parent === to || parent === LIBRARY_BLOCK_ID) continue
        const { doc } = slotOf(parent)
        const list = listOf(doc, parent, false)
        if (list === undefined) continue
        try {
          const entries = list.toArray() as unknown as DocumentEntry[]
          const i = entries.findIndex((e) => e.b === b)
          const e = entries[i]
          if (e?.from === undefined || entryOrigin(e, parent) !== origin) continue
          list.set(i, (e.r === 1 ? { b, r: 1 } : { b }) as unknown as Loro.Value)
          this.kept.wrote(parent, doc, null)
        } finally {
          list.free()
        }
      }
    }
  }
  /**
   * Each list to write, with its target and the list as it stands: kept from
   * the translator's last write while its bucket stands where that left it,
   * read from the bucket otherwise. The entries leaving each list join `left`.
   */
  private listPlans(read: Reading<R>, slotOf: (id: string) => ListSlot, left: Map<string, { parent: string; origin: string }>): ListPlan[] {
    const plans: ListPlan[] = []
    const { waits } = read
    for (const [parent, index] of read.lists) {
      const slot = slotOf(parent)
      const list = listOf(slot.doc, parent, index.length > 0)
      if (list === undefined) continue
      // A parent the index still holds keeps the entries waiting for their block (#111).
      const target =
        waits === null || (parent !== DOCUMENT_ROOTS && this.held.get(parent) === undefined) ? index : withWaiting(listIn(slot.doc, parent), index, waits)
      const kept = this.kept.read(parent, slot.frontiers)
      const had = kept?.entries ?? (list.toArray() as unknown as DocumentEntry[])
      // The index's own list, as its copy holds it: each block once (#1978).
      const basis = target === index && read.basis(parent, index) ? index : null
      const stretch = this.stretchFor(kept, had, target, basis)
      const want = new Set(stretch.target.map((e) => e.b))
      for (const e of stretch.had) if (!want.has(e.b)) left.set(e.b, { parent, origin: entryOrigin(e, parent) })
      plans.push({ parent, list, slot, had, stretch, once: want.size === stretch.target.length, basis })
    }
    return plans
  }

  /**
   * What of a list a write walks (#1978): the stretch where the list and the
   * index's copy of it (`basis`) differ, which a write under a long list
   * keeps to the rows it changed, or the whole list. The stretch needs both
   * to hold each block once. The index's copy does, and so does a list the
   * translator kept. A list read out of its bucket, as the first write after
   * a seed, an open or an import reads it, is checked, since a merge can
   * leave a block in it twice: one set over its blocks, where the walk of the
   * whole list builds a set and a map over it and finds every entry's place.
   * On a page of 100,000 rows the first Enter after an open held the main
   * process about 0.3 s, and the whole walk was 60 to 80 ms of it (measured
   * 2027-01-02). What remains is the bucket's load, the list's read and
   * Loro's first insert into it.
   */
  private stretchFor(kept: KeptList | null, had: readonly DocumentEntry[], target: readonly DocumentEntry[], basis: readonly DocumentEntry[] | null): Stretch {
    const byStretch = basis !== null && (kept !== null || eachOnce(had))
    if (had.length >= KEPT_FROM) this.walked[byStretch ? 'stretch' : 'whole']++
    if (basis === null || !byStretch) return { start: 0, had, target, after: 0 }
    return stretchOf(had, basis, kept?.basis?.length === had.length ? kept.basis : null)
  }
}

/** Whether a list holds each block once. */
function eachOnce(entries: readonly DocumentEntry[]): boolean {
  const seen = new Set<string>()
  for (const e of entries) {
    if (seen.has(e.b)) return false
    seen.add(e.b)
  }
  return true
}

/**
 * The buckets seeded from the index, `from` to `to`: every record, list and
 * settings row whose id falls in them, written by `peer` in a fixed order
 * into empty buckets (§7). Two computers that seed the same files make the same
 * operations, and their merge holds one copy of each.
 */
export function seedBuckets(db: Database, reader: DocumentReader, store: BucketStore, peer: bigint, buckets: readonly number[], plan: SeedPlan): void {
  reader.begin(plan.sharing)
  for (const b of buckets) {
    const doc = new loro.LoroDoc()
    doc.setPeerId(peer)
    for (const id of plan.blocks.get(b) ?? []) {
      const rec = reader.block(id)
      writeRecord(doc, id, rec)
      store.project(id, rec === null ? null : { hash: recordHash(rec), names: reader.names(id) })
    }
    for (const parent of plan.lists.get(b) ?? []) {
      const target = reader.list(parent)
      const list = listOf(doc, parent, target.length > 0)
      if (list === undefined) continue
      try {
        setList(list, target, () => null)
      } finally {
        list.free()
      }
    }
    for (const [table, owner] of plan.settings.get(b) ?? []) writeSettings(doc, table, owner, reader.settings(table, owner))
    doc.commit()
    if (doc.oplogFrontiers().length === 0) store.clear(b)
    else store.replace(b, doc.export({ mode: 'snapshot' }))
    doc.free()
  }
}

/** What each bucket holds of the index, each id in order: the seed's plan. */
export interface SeedPlan {
  blocks: Map<number, string[]>
  lists: Map<number, string[]>
  settings: Map<number, Array<[SettingsTable, string]>>
  /** The buckets that hold anything, in order. */
  buckets: number[]
  /**
   * What the workspace shared when the plan was made: the seed's
   * every bucket reads with this answer, so a seed of thousands of buckets
   * asks once. A block that joins a shared node or leaves one meanwhile is
   * named by the triggers (`shared_blocks`, `./triggers.ts`), and the drain
   * that follows the seed reads it again with a fresh answer.
   */
  sharing: Shares
}

export function seedPlan(db: Database, reader: DocumentReader, n: number): SeedPlan {
  reader.begin()
  const plan: SeedPlan = { blocks: new Map(), lists: new Map(), settings: new Map(), buckets: [], sharing: reader.shares() }
  const add = <T>(into: Map<number, T[]>, id: string, item: T) => {
    const b = bucketOf(id, n)
    let list = into.get(b)
    if (list === undefined) into.set(b, (list = []))
    list.push(item)
  }
  for (const id of db.prepare('SELECT id FROM blocks ORDER BY id').pluck().all() as string[]) add(plan.blocks, id, id)
  const parents = db
    .prepare(`SELECT DISTINCT ifnull(parent_id, '') AS p FROM placements WHERE parent_id IS NULL OR parent_id != ? ORDER BY p`)
    .pluck()
    .all(LIBRARY_BLOCK_ID) as string[]
  for (const p of parents) add(plan.lists, p, p)
  for (const table of SETTINGS) {
    const where = table.where === undefined ? '' : ` WHERE ${table.where}`
    let owners: string[]
    if (table.owner === null) owners = db.prepare(`SELECT 1 FROM ${table.table}${where} LIMIT 1`).get() === undefined ? [] : [DOCUMENT_ROOTS]
    else owners = db.prepare(`SELECT DISTINCT ${table.owner} FROM ${table.table}${where}`).pluck().all() as string[]
    if (table.table === 'tag_properties') owners = owners.map((name) => reader.tagId(name))
    for (const owner of [...new Set(owners)].sort()) add(plan.settings, owner, [table, owner] as [SettingsTable, string])
  }
  plan.buckets = [...new Set([...plan.blocks.keys(), ...plan.lists.keys(), ...plan.settings.keys()])].sort((a, b) => a - b)
  return plan
}

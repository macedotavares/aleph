// The workspace's part of a translate (EA13, docs/plans/ea13-devices-in-sync.md,
// §3; D1 of docs/plans/shared-node.md): what the document's triggers named,
// and what that names in turn, read again from the index in the document's
// form (`reader.ts`). A row whose name changed names the rows holding a label
// of it, a value's block names its holders, a calendar block the year and the
// month above it, a tag in the trash the tags that extend it. Each record is
// read against its projection, a block whose edited time alone moved is set
// alone, the long lists are read by change (`index-lists.ts`), and a rejoin's
// landing merges three ways (`three-way.ts`). The translator writes what this
// reads (`translator.ts`); a shared node gives its own part
// (`../sharing/translate.ts`).

import type { Database, Statement } from 'better-sqlite3'
import { DAYS_BLOCK_ID, DOCUMENT_ROOTS, LIBRARY_BLOCK_ID, bucketOf, formatOrgLink, present, type DocumentEntry } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { listIn, recordIn, rowsIn } from './doc-read.js'
import { IndexLists, type IndexListCounts } from './index-lists.js'
import { release, type Loro } from './loro.js'
import { SETTINGS, type BlockRecord, type DocumentReader, type SettingsRow, type SettingsTable } from './reader.js'
import type { BucketStore } from './store.js'
import { mergeList, mergeRecord, mergeRows } from './three-way.js'
import { recordHash, writeRecord, type Beside, type Reading, type Slots, type TranslatorPart } from './translator.js'
import type { DocumentChanges } from './triggers.js'
import { readWaiting } from './waiting.js'
import { readWaitingValues, withWaitingValues, type WaitingValues } from './waiting-values.js'

/** What is in one list and not the other. */
function apart(a: readonly string[], b: readonly string[]): string[] {
  return [...a.filter((x) => !b.includes(x)), ...b.filter((x) => !a.includes(x))]
}

/** The edited time `id`'s record holds; undefined for no record, or one that keeps no time. */
function updatedIn(doc: Loro.LoroDoc, id: string): number | undefined {
  const blocks = doc.getMap('blocks')
  try {
    const m = blocks.get(id) as Loro.LoroMap | undefined
    if (m === undefined) return undefined
    try {
      const at = m.get('updated')
      return typeof at === 'number' ? at : undefined
    } finally {
      release(m)
    }
  } finally {
    blocks.free()
  }
}

/** `id`'s record's edited time set to `at`, and nothing else. The record is there: `updatedIn` read its time. */
function setUpdated(doc: Loro.LoroDoc, id: string, at: number): void {
  const blocks = doc.getMap('blocks')
  try {
    const m = blocks.ensureMergeableMap(id)
    try {
      m.set('updated', at)
    } finally {
      m.free()
    }
  } finally {
    blocks.free()
  }
}

/** What the session's changes name, before the records are read: the blocks read whole, the times alone, the lists, the settings rows. */
interface Named {
  blocks: Set<string>
  timeOnly: Set<string>
  trails: Set<string>
  tagNames: Set<string>
  listed: Set<string>
  /** A settings table's owners named past the triggers' own: the tags that extend a tag in or out of the trash. */
  owners: Map<string, Set<string>>
}

/**
 * A rejoin landing (#1378): each record, list and settings row the take has
 * still to write into the index, merged three ways (`three-way.ts`) against
 * the index's value when the rejoin began, so a write of yours keeps your
 * edit and the other computer's; written into the bucket itself.
 */
function againstWas(
  beside: Beside,
  was: NonNullable<Beside['was']>,
  read: { records: Map<string, BlockRecord | null>; lists: Map<string, readonly DocumentEntry[]>; settings: Array<[SettingsTable, string, SettingsRow[]]> },
  docOf: (id: string) => Loro.LoroDoc,
): void {
  for (const [id, rec] of read.records) {
    const before = beside.pending('record', id) ? was.record(id) : undefined
    if (before !== undefined) read.records.set(id, againstWasRecord(beside, { id, before, rec }, recordIn(docOf(id), id)))
  }
  for (const [parent, target] of read.lists) {
    const before = beside.pending('list', parent) ? was.list(parent) : undefined
    if (before !== undefined) read.lists.set(parent, mergeList(before, target, listIn(docOf(parent), parent)))
  }
  for (const entry of read.settings) {
    const [table, owner, rows] = entry
    const before = beside.pending('settings', owner, table.table) ? was.rows(table.table, owner) : undefined
    if (before !== undefined) entry[2] = mergeRows(before, rows, rowsIn(docOf(owner), table, owner))
  }
}

/** One record of a rejoin landing merged three ways; a text both sides changed goes to `lost`. */
function againstWasRecord(
  beside: Beside,
  r: { id: string; before: BlockRecord | null; rec: BlockRecord | null },
  bucket: BlockRecord | null,
): BlockRecord | null {
  const merged = mergeRecord(r.before, r.rec, bucket)
  if (merged.text !== undefined) beside.lost?.(r.id, merged.text.mine, Number(bucket?.own['updated'] ?? 0))
  return merged.value
}

export class WorkspaceReading implements TranslatorPart<BlockRecord> {
  /** The long lists as the index holds them, kept by change (#1978). */
  private readonly indexLists: IndexLists
  /** The rows whose text holds a mention of a block with a given label. */
  private readonly mentioning: Statement
  /** The trails with an end naming a block with a given label. */
  private readonly trailsNaming: Statement
  /** The rows whose text links a block the index holds, and the trails with an end naming it, whatever label each holds. */
  private readonly linkedBy: Statement
  /** The holders of the values naming a block with a label of their own: an empty one always follows. */
  private readonly ownLabelled: Statement
  /** A block's parents. */
  private readonly parents: Statement
  /** What a row's text links to. */
  private readonly linked: Statement
  /** A block's children. */
  private readonly children: Statement
  /** The blocks a tag's name is on: its carriers, and its template copies. */
  private readonly carriers: Statement
  /** The blocks under a parent that stand in more than one place. */
  private readonly clonesUnder: Statement
  /** The tags that extend a tag, or take it for their children: what they read leaves it out while it is in the trash. */
  private readonly linkingTag: Statement

  constructor(
    private readonly db: Database,
    private readonly store: BucketStore,
    private readonly reader: DocumentReader,
  ) {
    this.indexLists = new IndexLists(db, reader)
    this.mentioning = db
      .prepare(
        `SELECT l.source_id FROM block_links l JOIN blocks b ON b.id = l.source_id
          WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block' AND instr(b.content, ?) > 0`,
      )
      .pluck()
    this.parents = db.prepare('SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL').pluck()
    this.children = db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck()
    this.carriers = db.prepare('SELECT block_id FROM block_tags WHERE tag = ? AND implied = 0 UNION SELECT id FROM blocks WHERE template_tag = ?').pluck()
    this.clonesUnder = db
      .prepare(
        'SELECT p.block_id FROM placements p WHERE p.parent_id = ? AND EXISTS (SELECT 1 FROM placements q WHERE q.block_id = p.block_id AND q.id != p.id)',
      )
      .pluck()
    this.linkingTag = db
      .prepare("SELECT 'tag_extends', tag_id FROM tag_extends WHERE parent_id = ? UNION SELECT 'tag_children', tag_id FROM tag_children WHERE child_id = ?")
      .raw()
    this.linked = db.prepare("SELECT DISTINCT target FROM block_links WHERE source_kind = 'block' AND source_id = ?").pluck()
    this.trailsNaming = db.prepare('SELECT block_id FROM block_trails WHERE (from_id = ? AND from_label = ?) OR (to_id = ? AND to_label = ?)').pluck()
    this.linkedBy = db
      .prepare(
        `SELECT 0, source_id FROM block_links WHERE target = @id AND kind = 'id' AND source_kind = 'block' AND EXISTS (SELECT 1 FROM blocks WHERE id = @id)
          UNION ALL SELECT 1, block_id FROM block_trails WHERE (from_id = @id OR to_id = @id) AND EXISTS (SELECT 1 FROM blocks WHERE id = @id)`,
      )
      .raw()
    this.ownLabelled = db
      .prepare(
        "SELECT DISTINCT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ? AND v.value != ''",
      )
      .pluck()
  }

  /** What the index's copies of long lists spared, counted (`IndexLists.counts`): for tests. */
  indexListCounts(): IndexListCounts {
    return this.indexLists.counts()
  }

  writeRecord(doc: Loro.LoroDoc, id: string, rec: BlockRecord | null): boolean {
    return writeRecord(doc, id, rec)
  }

  /** What `changes` name, read from the index in the document's form; a time alone set in its bucket here. */
  read(changes: DocumentChanges, slots: Slots, beside: Beside | undefined): Reading<BlockRecord> {
    this.reader.begin()
    const get = (kind: string): ReadonlySet<string> => changes.get(kind) ?? new Set()
    const named = this.named(get, beside)
    this.renamed(named)
    this.linkedAndHeld(named, get)
    this.calendar(named, get)
    // A block read whole writes its time with the rest.
    for (const id of named.blocks) named.timeOnly.delete(id)

    const out: Reading<BlockRecord> = {
      records: new Map(),
      projections: new Map(),
      lists: new Map(),
      settings: [],
      waits: this.waits(),
      basis: (parent, list) => this.indexLists.holds(parent, list),
    }
    // A holder whose value waits for its block reads with that value, where its record has it (#2128, `waiting-values.ts`).
    const waits = readWaitingValues(this.store)
    for (const id of named.blocks) this.readWhole(id, slots, waits, out)
    const stamped = this.timesAlone(named.timeOnly, slots, waits, out)
    for (const parent of named.listed) if (parent !== LIBRARY_BLOCK_ID) out.lists.set(parent, this.indexLists.read(parent))
    this.settingsOf(named, get, out)
    if (beside?.was !== undefined) againstWas(beside, beside.was, out, (id) => this.store.doc(bucketOf(id, this.store.n)))
    // A time set alone: the projection follows the bucket, so a later read whole that comes back to an earlier state is written.
    for (const [id, at] of stamped) {
      const doc = slots.docFor(id, 'record')
      setUpdated(doc, id, at)
      out.projections.set(id, { hash: recordHash(present(recordIn(doc, id))), names: this.store.projection(id)?.names ?? this.reader.names(id) })
    }
    return out
  }

  /** The blocks the triggers named, and what a trash row, a value or a tag's name names. */
  private named(get: (kind: string) => ReadonlySet<string>, beside: Beside | undefined): Named {
    // What the index holds now, by id.
    const blocks = new Set(get('block'))
    const holder = statement(this.db, 'SELECT block_id FROM block_properties WHERE id = ?', { pluck: true })
    for (const row of get('value')) {
      const h = holder.get(row) as string | undefined
      if (h !== undefined) blocks.add(h)
    }
    // A block whose edited time alone moved (#1931): its record's time is
    // set alone, below, with no read of the record. One a landing take has
    // still to write is read whole, the one way that writes beside the import.
    const timeOnly = new Set<string>()
    for (const id of get('edited')) {
      if (beside?.pending('record', id) === true) blocks.add(id)
      else if (!blocks.has(id)) timeOnly.add(id)
    }
    // A tag's name that may name another tag block now: its carriers and
    // template copies read it again, and every block it could name has its
    // bindings read again.
    const tagNames = new Set(get('tagName'))
    for (const name of get('tagIdentity')) {
      tagNames.add(name)
      for (const id of this.carriers.all(name, name) as string[]) blocks.add(id)
    }
    const listed = new Set([...get('list')].filter((p) => p !== LIBRARY_BLOCK_ID))
    // A parent whose list changed, or one of whose rows went in or out of
    // the trash: its record may be written or not now (a value's line with a
    // child under it, a day with its first row or its last).
    for (const parent of listed) if (parent !== DOCUMENT_ROOTS) blocks.add(parent)
    return { blocks, timeOnly, trails: new Set(get('s:block_trails')), tagNames, listed, owners: this.trashed(blocks, get) }
  }

  /** What a row going into the trash or coming out of it names; the tags that extend a tag in or out of it, by table. */
  private trashed(blocks: Set<string>, get: (kind: string) => ReadonlySet<string>): Map<string, Set<string>> {
    const owners = new Map<string, Set<string>>()
    for (const id of get('s:trash')) {
      for (const parent of this.parents.all(id) as string[]) blocks.add(parent)
      // A value's block in or out of the trash: in it, it is no line of its
      // holder's (`ownLine`), so it and its holders are read again, below. It
      // goes there with the one row whose field holds it (#1406).
      if (this.reader.hasHolders(id)) blocks.add(id)
      // A clone placed under a block in or out of the trash: the place its
      // heading is written under may be another now.
      for (const clone of this.clonesUnder.all(id) as string[]) blocks.add(clone)
      // A tag in or out of the trash: the tags that extend it or take it for
      // their children read it again (`SETTINGS`' where).
      for (const [table, tag] of this.linkingTag.all(id, id) as Array<[string, string]>) {
        let set = owners.get(table)
        if (set === undefined) owners.set(table, (set = new Set(get(`s:${table}`))))
        set.add(tag)
      }
    }
    return owners
  }

  /**
   * A block whose names changed: the rows holding a label one name gives
   * and the other doesn't read it differently now, as following or as
   * their own (a rename's relabel, a node turned into code, an edit in
   * the file).
   *
   * A block the document keeps no record of has no names kept to compare,
   * so every row and trail that links it is read again, whatever label each
   * holds (backlog #2074): it was made under an id rows here already link,
   * as the merge's upkeep makes a block a take dropped again under a link's
   * label (`stubLinksToGone`). The holders of its values are read again
   * after this. One the index doesn't hold is left: the writer translates a
   * take's writes before its upkeep, and a read at the drop would write
   * each such row twice.
   */
  private renamed(named: Named): void {
    for (const id of [...named.blocks]) {
      const was = this.store.projection(id)?.names
      if (was === undefined) {
        for (const [trail, by] of this.linkedBy.all({ id }) as Array<[number, string]>) (trail === 1 ? named.trails : named.blocks).add(by)
        continue
      }
      const now = this.reader.names(id)
      if (now !== was) this.relabelled(id, JSON.parse(was) as [string[], string[]], JSON.parse(now) as [string[], string[]], named)
    }
  }

  /** The rows and trails that read a label `id`'s names gave before or give now, read again. */
  private relabelled(
    id: string,
    [mentionsWere, valuesWere]: [string[], string[]],
    [mentionsNow, valuesNow]: [string[], string[]],
    { blocks, trails }: Named,
  ): void {
    for (const label of apart(mentionsWere, mentionsNow)) {
      for (const row of this.mentioning.all(id, formatOrgLink(id, label)) as string[]) blocks.add(row)
      for (const trail of this.trailsNaming.all(id, label, id, label) as string[]) trails.add(trail)
    }
    // A value's label reads against a name flattened as the files write
    // it, so the holders are found by having a label of their own, never
    // by the label's text (EA15b part 2d).
    if (apart(valuesWere, valuesNow).length > 0) for (const h of this.ownLabelled.all(id) as string[]) blocks.add(h)
  }

  /** What a row links to where a link decides whether it is written, and a value's line's holders. */
  private linkedAndHeld({ blocks }: Named, get: (kind: string) => ReadonlySet<string>): void {
    this.linkedFrom(blocks, get)
    // A value's block written as the value's line is its holders' to keep:
    // a change to it, or to what makes it one, is theirs too. A node the
    // document keeps a record of, that is no line now, was none before (a
    // block with a line has no record), so it reaches its holders through
    // its names alone, above (EA15b part 2d).
    for (const id of [...blocks]) {
      if (this.reader.ownLine(id) === null && this.store.projection(id) !== undefined) continue
      for (const h of this.reader.holdersOf(id)) blocks.add(h)
    }
  }

  private linkedFrom(blocks: Set<string>, get: (kind: string) => ReadonlySet<string>): void {
    const reader = this.reader
    // What a row links to, where a link decides whether it is written (a
    // day, a value's block): a row trashed, restored or turned into code
    // links no more, or again. The trash takes a row and gives it back with
    // its links in the index, so such a row is named by the trash alone
    // (backlog #1861).
    for (const id of new Set([...blocks, ...get('s:trash')])) {
      for (const target of this.linked.all(id) as string[]) {
        if (reader.calendarDepth(target) !== null || reader.hasHolders(target)) blocks.add(target)
      }
    }
  }

  /** The calendar blocks a change names: the months and days under a block placed in the calendar, and the years and months above a calendar block. */
  private calendar({ blocks, listed }: Named, get: (kind: string) => ReadonlySet<string>): void {
    // A block placed in the calendar or taken out of it: the months and days
    // under it are the calendar's to leave out, or no more.
    for (const id of get('calendar')) {
      let level = [id]
      for (let depth = 0; depth < 2 && level.length > 0; depth++) level = this.levelBelow(level, blocks, listed)
    }
    // A year, month or day is written while something under it is: the ones
    // above a changed calendar block, and their lists, are read again.
    for (const id of [...blocks]) {
      if (this.reader.calendarDepth(id) === null) continue
      for (const up of this.reader.calendarAbove(id)) {
        blocks.add(up)
        listed.add(up)
      }
      listed.add(DAYS_BLOCK_ID)
    }
  }

  /** The rows under a level of calendar blocks, each read again, and each level's list. */
  private levelBelow(level: readonly string[], blocks: Set<string>, listed: Set<string>): string[] {
    const next: string[] = []
    for (const parent of level) {
      listed.add(parent)
      for (const child of this.children.all(parent) as string[]) {
        blocks.add(child)
        next.push(child)
      }
    }
    return next
  }

  /** A record read again, and kept where it reads differently from what the document holds. */
  private readWhole(id: string, slots: Slots, waits: WaitingValues, out: Reading<BlockRecord>): void {
    const rec = withWaitingValues(
      this.reader.block(id),
      waits.get(id),
      () => recordIn(slots.docFor(id, 'record'), id),
      (b) => statement(this.db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true }).get(b) !== undefined,
    )
    const was = this.store.projection(id)
    const hash = rec === null ? null : recordHash(rec)
    if ((was?.hash ?? null) === hash) {
      if (rec !== null && present(was).names !== this.reader.names(id)) out.projections.set(id, { hash: present(hash), names: this.reader.names(id) })
      return
    }
    out.records.set(id, rec)
    out.projections.set(id, rec === null ? null : { hash: present(hash), names: this.reader.names(id) })
  }

  /**
   * A time alone: read in one statement, and set where the bucket reads
   * another minute. A block the index or the bucket holds no record of,
   * or whose record keeps no time, is read whole: this path makes no
   * record, and leaves none half written.
   */
  private timesAlone(timeOnly: ReadonlySet<string>, slots: Slots, waits: WaitingValues, out: Reading<BlockRecord>): Map<string, number> {
    const stamped = new Map<string, number>()
    const times = this.reader.updatedTimes([...timeOnly])
    for (const id of timeOnly) {
      const at = times.get(id)
      const had = at === undefined ? undefined : updatedIn(slots.docFor(id, 'record'), id)
      if (at === undefined || had === undefined) this.readWhole(id, slots, waits, out)
      else if (had !== at) stamped.set(id, at)
    }
    return stamped
  }

  /** The settings rows named: a tag's bindings by its name, the trails a rename names, each table's owners. */
  private settingsOf({ tagNames, trails, owners }: Named, get: (kind: string) => ReadonlySet<string>, out: Reading<BlockRecord>): void {
    for (const table of SETTINGS) {
      const of =
        table.table === 'tag_properties'
          ? [...tagNames].flatMap((name) => this.reader.tagOwners(name))
          : table.table === 'block_trails'
            ? [...trails]
            : [...(owners.get(table.table) ?? get(`s:${table.table}`))]
      for (const owner of new Set(of)) out.settings.push([table, owner, this.reader.settings(table, owner)])
    }
  }

  /** The blocks a list waits for, which no import has brought yet: their entries stay in the document's lists (#111). Null when none waits. */
  private waits(): ((b: string) => boolean) | null {
    const awaited = readWaiting(this.store).blocks
    if (awaited.size === 0) return null
    const held = statement(this.db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
    return (b) => awaited.has(b) && held.get(b) === undefined
  }
}

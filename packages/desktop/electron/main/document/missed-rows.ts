// The rows the files missed, back in the index from the shared record (backlog
// #2050, docs/plans/rebuild-brings-back-missed-rows.md). A rebuild that can't
// vouch for the index before it (Aleph stopped within a second of a write, a
// recorded file had no copy) loads files that lack what Aleph's last write
// never held: a row another computer sent in that second, or one typed here.
// The record holds each, so it comes back where the record places it, beside
// what the files changed meanwhile, and the next save writes it. A list takes
// the rejoin's rule (`mergeList`, `three-way.ts`), with the record's list less
// those rows as the base, so only they are added. What the rebuild dropped of
// what the last write held goes from the record, as #2031 made it go, unless a
// block waits for its place (#2100).

import type { Database } from 'better-sqlite3'
import { FIELDS_KIND, LIBRARY_BLOCK_ID, TAGS_BLOCK_ID, bucketOf, dateOfId, dayBlockId, isSchemaContainerKind, present, type DocumentEntry } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { markIndexDirty } from '../org-file-state.js'
import { reconcileLibraryFilingOf } from '../services/library-filing.js'
import { Applier, noNames } from './applier.js'
import { recordIn } from './doc-read.js'
import { DocumentSide } from './document-side.js'
import { DocumentReader, SETTINGS, type BlockRecord } from './reader.js'
import { TAKING_META, type BucketStore } from './store.js'
import { trashUnplaced } from './stranded.js'
import { mergeList } from './three-way.js'
import { nameDropped, type Dropped, type Missed } from './triggers.js'
import { namedWhileWaiting, noteUnplaced, readUnplaced } from './unplaced.js'

/** The settings tables a block's own rows are kept in by its id: a tag's bindings wait for its row (`writeBack`), and the workspace's settings go by key. */
const OWN_SETTINGS = SETTINGS.filter((t) => t.owner !== null && t.table !== 'tag_properties' && t.table !== 'workspace_settings')

/** The document's side, with the lists `merged` gives, as the applier is to write them. */
class MergedSide extends DocumentSide {
  constructor(
    store: BucketStore,
    private readonly merged: ReadonlyMap<string, DocumentEntry[]>,
  ) {
    super(store)
  }

  override list(parent: string): DocumentEntry[] {
    return this.merged.get(parent) ?? super.list(parent)
  }
}

/** Whether `id` is a day's, which the applier makes from its date when a list under it lands. */
function isDay(id: string): boolean {
  const date = dateOfId(id)
  return date !== null && date.d !== null && dayBlockId(date.y, date.m, date.d) === id
}

/** A record's kind, when it names one. */
function kindOf(r: BlockRecord | undefined): string | null {
  const kind = r?.own['kind']
  return typeof kind === 'string' ? kind : null
}

/**
 * The record follows a rebuild of the index `db` (#2016, #2031, #2050): what
 * the files missed comes back (`bringBackMissed`), and what the rebuild
 * dropped, with the nodes among the missed that the files write nowhere, is
 * named for the translator (`nameDropped`). While a block waits for its place
 * or a take is half landed, the waiting blocks come back still waiting, and
 * nothing goes to the Trash or is named: a waiting block is in no file, and
 * its record would go from every computer (#2100). Gives the rows brought back.
 */
export function followRebuild(db: Database, store: BucketStore, dropped: Dropped, now: number): string[] {
  // Read before the bring-back, which writes down what it leaves with no place.
  const waiting = readUnplaced(store)
  const waits = waiting.length > 0 || store.meta(TAKING_META) !== null ? new Set(waiting) : null
  const missed = dropped.missed === undefined ? { back: [], loose: [] } : bringBackMissed(db, store, dropped.missed, now, waits)
  if (waits !== null) return missed.back
  const named = missed.loose.length === 0 ? dropped : { ...dropped, blocks: [...dropped.blocks, ...missed.loose] }
  nameDropped(db, namedWhileWaiting(store, named))
  return missed.back
}

/** The records the store holds of `ids`, by id. */
function recordsOf(store: BucketStore, ids: readonly string[]): Map<string, BlockRecord> {
  const records = new Map<string, BlockRecord>()
  for (const id of ids) {
    const r = recordIn(store.doc(bucketOf(id, store.n)), id)
    if (r !== null) records.set(id, r)
  }
  store.trim()
  return records
}

/**
 * Of the missed the record holds, those that come back: each the index before
 * placed, each one waiting for its place (`waits`, #2100), and each value's
 * node one of those holds, followed through its own fields. `loose`: the rest,
 * which the files write nowhere.
 */
function whatComes(missed: Missed, records: ReadonlyMap<string, BlockRecord>, waits: ReadonlySet<string> | null): { coming: Set<string>; loose: string[] } {
  const coming = new Set(missed.placed.filter((id) => records.has(id)))
  const unplaced = new Set(missed.unplaced.filter((id) => records.has(id)))
  for (const id of unplaced) {
    if (waits?.has(id) !== true) continue
    coming.add(id)
    unplaced.delete(id)
  }
  const queue = [...coming]
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    const refs = [...present(records.get(id)).fields.values()].flatMap((field) => field.v.flatMap((v) => (typeof v === 'string' ? [] : [v.ref])))
    for (const ref of refs) {
      if (!unplaced.delete(ref)) continue
      coming.add(ref)
      queue.push(ref)
    }
  }
  return { coming, loose: [...unplaced] }
}

/** Where the bring-back writes: the rebuilt index, its reader, and the document's side. */
interface Into {
  db: Database
  store: BucketStore
  reader: DocumentReader
  side: DocumentSide
}

/**
 * The lists the applier writes: under a parent the files hold, its list as the
 * rebuilt index holds it, with the rows coming back where the record places
 * them; under a row coming back, the rows coming back with it, its references
 * to nodes the index holds, and a row the index holds that the record still
 * lists where the files place it. One the record lists there no more moved
 * under it, and the files' place stands. A Fields or a Template under a node
 * the files hold stays out of `coming`: the load made the node its own.
 */
function mergedLists(at: Into, missed: Missed, coming: Set<string>, records: ReadonlyMap<string, BlockRecord>): Map<string, DocumentEntry[]> {
  const { db, reader, side } = at
  const held = statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
  const holds = (id: string) => held.get(id) !== undefined
  const merged = new Map<string, DocumentEntry[]>()
  for (const parent of missed.lists) {
    if (parent === LIBRARY_BLOCK_ID || coming.has(parent) || (!holds(parent) && !isDay(parent))) continue
    const mine = side.list(parent)
    for (const e of mine) if (coming.has(e.b) && isSchemaContainerKind(kindOf(records.get(e.b)))) coming.delete(e.b)
    const adds = new Set(mine.filter((e) => coming.has(e.b)).map((e) => e.b))
    if (adds.size === 0) continue
    merged.set(
      parent,
      mergeList(
        mine.filter((e) => !adds.has(e.b)),
        mine,
        reader.list(parent),
      ),
    )
  }
  const placesOf = statement(db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL', { pluck: true })
  const stillListed = (id: string): boolean => {
    const parents = placesOf.all(id) as string[]
    return parents.length > 0 && parents.every((p) => side.list(p).some((e) => e.b === id))
  }
  for (const id of coming)
    merged.set(
      id,
      side.list(id).filter((e) => coming.has(e.b) || (holds(e.b) && (e.r === 1 || stillListed(e.b)))),
    )
  return merged
}

/**
 * The days among `merged`'s parents that the index lacks, which the applier makes from their date (`isDay`) as their
 * list lands: the record keeps no record of a day the files leave out, such as one in the Trash, so none is among
 * the blocks coming back, and only its trash row says where it stands (#2126).
 */
function madeDays(db: Database, merged: ReadonlyMap<string, DocumentEntry[]>): string[] {
  const held = statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
  return [...merged.keys()].filter((id) => isDay(id) && held.get(id) === undefined)
}

/**
 * `coming` written into the index through the applier, with `merged`'s lists and their own settings rows, and the
 * trash rows of the days it makes (`days`). Then the bindings of each tag among them, and of each tag whose Fields
 * list took a field back, which the document keeps by the tag's id and the index by its name: they go once the tag's
 * row is in. Gives the blocks it put in a list or took out of one.
 */
function writeBack(at: Into, coming: ReadonlySet<string>, merged: ReadonlyMap<string, DocumentEntry[]>, now: number, days: readonly string[]): string[] {
  const { db, store, reader } = at
  const names = noNames()
  for (const id of coming) names.records.add(id)
  for (const parent of merged.keys()) names.lists.add(parent)
  for (const table of OWN_SETTINGS) names.settings.set(table.table, new Set(coming))
  // A day trashed whole comes back in the Trash: before, it came back out of it, and the other computer, which held it there, left it out of the record (#1944's case).
  for (const id of days) names.settings.get('trash')?.add(id)
  const applier = new Applier(db, reader, new MergedSide(store, merged))
  const { placed } = applier.apply(names, now)
  const underTags = statement(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?', { pluck: true })
  const holderOf = statement(db, `SELECT p.parent_id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.block_id = ? AND b.kind = '${FIELDS_KIND}'`, {
    pluck: true,
  })
  const near = [...coming, ...[...merged.keys()].flatMap((id) => holderOf.all(id) as string[])]
  const tags = [...new Set(near)].filter((id) => underTags.get(id, TAGS_BLOCK_ID) !== undefined)
  if (tags.length === 0) return placed
  const bindings = noNames()
  bindings.settings.set('tag_properties', new Set(tags))
  applier.apply(bindings, now)
  return placed
}

/**
 * The blocks the files missed that the record holds, written into the index
 * (`whatComes`, `mergedLists`). A row whose every place is gone goes to the
 * Trash (#1956's rule), and the index is marked as holding what the files
 * lack. `loose`: the missed the record holds that the files write nowhere, for
 * the record to drop. `waits`, while blocks wait for their place: those come
 * back still waiting, and nothing goes to the Trash.
 */
function bringBackMissed(
  db: Database,
  store: BucketStore,
  missed: Missed,
  now: number,
  waits: ReadonlySet<string> | null,
): { back: string[]; loose: string[] } {
  const records = recordsOf(store, [...missed.placed, ...missed.unplaced])
  const { coming, loose } = whatComes(missed, records, waits)
  if (coming.size === 0) return { back: [], loose }
  const reader = new DocumentReader(db)
  reader.begin()
  const at: Into = { db, store, reader, side: new DocumentSide(store) }
  const merged = mergedLists(at, missed, coming, records)
  const placed = writeBack(at, coming, merged, now, madeDays(db, merged))
  if (waits === null) {
    // A row whose every place the files took away for good: to the Trash, filed in the Library.
    trashUnplaced(db, [...coming])
    // The applier wrote it down as waiting for its place; the Trash gave it one.
    noteUnplaced(db, store, { made: [], placed: [] })
  }
  // The Library's filing, as a take's follow-up runs it over the rows it wrote and placed (`merge-upkeep.ts`); a row that waits keeps waiting.
  reconcileLibraryFilingOf(
    { db, requestOrgSync: () => {} },
    [...new Set([...coming, ...placed])].filter((id) => waits?.has(id) !== true),
  )
  markIndexDirty(db)
  return { back: [...coming], loose }
}

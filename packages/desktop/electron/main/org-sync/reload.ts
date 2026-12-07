// A reload by heading (EA11, docs/plans/ea11-a-reload-that-takes-what-changed.md, §1).
//
// The index holds what a load of `before` builds (P1's guarantee). A reload
// brings it to what a load of `after` builds by writing only what differs:
// both texts are read by the load's own walks (`./load.ts`), each with the
// trash file grafted in as the load reads it, and compared heading by
// heading. A heading whose own rows read differently is written again; the
// places under a parent whose list reads differently are written again,
// each keeping the id it had (the windows key rows by it); a heading gone
// takes its rows with it. The load's repair passes then run, and the
// session's triggers record every write: the next save writes back what the
// passes changed, and the windows hear a change set naming what changed.
//
// A text it can't make exactly returns a reason, and the caller rebuilds.
// `reload.test.ts` holds the result equal to a full load of `after`, over
// random edits.
//
// By file (EA12a, docs/plans/ea12-the-folder-of-org-files.md, §2): the
// texts are the changed files alone, with the files of the nodes above them
// (`reloadByFiles`), joined; what the other files hold is the index's, which
// `IndexFiles` reads. Where the comparison would read a file it doesn't hold
// (a heading copied in from one, a block placed there as well, a trash entry
// with places there, a field renamed, which every file's drawers read), it
// writes nothing and names the files, and the reload runs again with them.
//
// In part (EA15b part 4, docs/plans/ea15-the-budgets.md): each changed file
// is cut down to the headings that differ and the ones above them
// (`textsInPart`, `@aleph/org`'s `readInPart`). A heading kept with children
// left out is `ajar`: the comparison holds it to be one heading under one
// parent in both texts and writes no list of it. Where it would read what a
// part leaves out (a heading the index holds there, a place of a block
// placed again, a text linking a stub, a row a trash entry names), it asks
// for the file, which is read whole from then on.
//
// By window (EA15b part 4c): a list whose children changed at one end is
// read without the alike children at its start and its end, but for the
// neighbour on each side (`windowed`). It is written between those two, as
// any list is; where the index gives no keys between them, its file is read
// whole, since written whole it would drop the children left out. And what
// the comparison needs of a file it can name by heading it asks by heading
// (`NeedFiles`' headings): a row a trash entry names, a place a block
// placed again holds in a file the read leaves out, a text linking a
// heading gone. That file, changed or not, is cut down to those headings
// and the ones above them. A try asks for everything the index can name at
// once (step 4): the Trash's asks are followed to their end, a row asked
// for counting as held, and where they are by heading alone the comparison
// runs beside them and its asks join theirs.
//
// In slices (EA15b part 4, step 7): the comparison and the writes are apart
// (`planReload`). The writes are steps, a generator with no transaction of
// its own, which a reload in one go drives to its end inside one
// (`reloadByHeading`), and the session's write line a slice a tick when
// they are many (`reloadByFilesLong`, `services/write-line.ts`).
//
// In turns (EA15b part 4b, steps 6 and 7): what a try needs of the files it
// left out it asks before its first write, so a try that needs more files
// has written nothing. A reload by file whose try asks for more files,
// reads texts past a million characters or plans many headings goes on in
// turns (`readTries`' `Turn`, `reloadByFilesLong`): each try is a task of
// its own, the session's write line held from the first turn to the landing.
import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import {
  ANCHOR_FILE,
  ANCHOR_IDS,
  CALENDAR_DIR,
  DAYS_BLOCK_ID,
  HOME_FILE,
  LIBRARY_DIR,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  ROOT_BLOCK_ID,
  TAGS_BLOCK_ID,
  TEMPLATE_KIND,
  extractInlineLinks,
  graftTrash,
  indexToKey,
  parse,
  parseInChunks,
  parsePreamble,
  parseTrashPlace,
  readInPart,
  resolveDrawerKey,
  yearFile,
  type OrgBlock,
  type PartRead,
} from '@aleph/org'
import { CODE_KIND, generateNKeysBetween, present } from '@aleph/shared'
import { seedIfNeeded } from '../db/seed.js'
import { statement } from '../db/statements.js'
import { syncTagTemplate } from '../services/tag-blocks.js'
import { dropCalendarBlocksFromLibrary, sortCalendar } from '../services/calendar-blocks.js'
import { reconcileFilingInOrderSteps, refileInLibrarySteps, valueTargets } from '../services/library-filing.js'
import { dropSchemaBlocksFromLibrary } from '../services/schema-blocks.js'
import { loadTagChildren, type PendingChildren } from '../services/tag-children.js'
import { ensureTagColors } from '../services/tag-colors.js'
import { settleStoredSources } from '../services/tag-fields.js'
import { behindNote, followBehind, listBehind, writtenName } from '../services/labels-behind.js'
import { nodeValueLabel } from '../services/value-labels.js'
import { blocksAtOrBelow, lineageOf, loadTagExtends, type PendingExtends } from '../services/tag-lineage.js'
import { reconcileTaskFieldsAtLoad } from '../services/tag-tasks.js'
import { settleTrashHeld } from '../services/trash-held.js'
import { runSteps } from '../services/write-line.js'
import { readDrawerView } from '../services/views.js'
import { convertDayClonesToLinks, convertSoleLinkWrappers } from './clone-repairs.js'
import { IndexFiles } from './file-scope.js'
import { settleDateValues } from './date-stamps.js'
import { readIndexZone } from '../org-file-state.js'
import {
  clearOrphanTemplateMarks,
  collapseDuplicatePlacements,
  definitionIds,
  ensureTagContainers,
  makeStub,
  readBindings,
  readDefinitions,
  readTree,
  trashTemplateGhosts,
  writeBindings,
  writeDefinitions,
  writeTagTasks,
  writeTagFieldSettings,
  writeTreeSteps,
  type DefinitionHeading,
  type LoadOptions,
  type TagBindings,
  type TreeBlock,
  type TreeLookups,
  type TreeScope,
  type TreeStep,
} from './load.js'
import { fieldOfKey, readFieldLookups, type FieldLookups } from '../services/drawer-fields.js'

/** The org file's text and the trash file's, as one version of the workspace. */
export interface WorkspaceTexts {
  text: string
  trash: string
}

export type Reloaded =
  | {
      ok: true
      /** Headings whose own rows were written again, came or went. */
      headings: number
      /** Parents whose places were written again. */
      lists: number
      /** The blocks whose own rows were written, came or went: the editors showing one take its text. */
      changed: string[]
      /** The headings that read differently in the text: what the toast counts. */
      outside: number
      /** The rows that hold what changed, by id, with how many of their rows did (the toast's places). */
      places: Array<{ id: string; rows: number }>
    }
  | {
      ok: false
      reason: string
      /** The files a reload by file needs read as well, or every file: it ran with fewer and wrote nothing. */
      need?: string[] | 'all'
      /**
       * A reload by file given a `long` stopped where it would go in turns: the
       * headings it would write, at or past that `long`, or 0 at a turn (a try
       * asked for more files, or read long texts). It wrote nothing, and
       * `reloadByFilesLong` goes on from there.
       */
      long?: number
    }

/**
 * A reload's writes, still to make (`planReload`): `steps` makes them, with
 * no transaction of its own, each `yield` a place it may pause, giving how
 * many of `size` are done. It throws for a file only its own writes show
 * the comparison needs (a field renamed, a link a heading read anew
 * gained), and its caller rolls back; every other is `planReload`'s to ask
 * for, before a step runs.
 */
export interface ReloadPlan {
  /** The headings it writes anew or takes away. */
  size: number
  steps: Generator<number, Reloaded, void>
}

/** What `reloadByHeading` takes beside the texts: the load's template broadcast, and a read by file's scope. */
export type ReloadOptions = Pick<LoadOptions, 'syncTagTemplate'> & {
  now?: number
  /**
   * The id a place written anew takes when another index holds it: the
   * rebuild behind the window's catch-up takes the kept index's (§2).
   */
  placementId?: (blockId: string, parentId: string) => string | undefined
  /** The texts are some of the folder's files (`reloadByFiles`). */
  scope?: ReadScope
}

/**
 * A reload that read some of the folder's files (EA12a): what the others
 * hold is the index's.
 */
interface ReadScope {
  /** The files the texts hold. */
  files: ReadonlySet<string>
  /** Where the index's blocks are written. */
  where: IndexFiles
  /** The files of `files` read in part (EA15b part 4): the headings that differ, and the ones above them. */
  parts?: ReadonlySet<string>
  /** Each heading the texts hold with children left out, and its file. */
  ajar?: ReadonlyMap<string, string>
  /** Each heading whose list the texts hold by its window (EA15b part 4c), and its file: the alike children at its start and its end left out, but for a neighbour on each side. */
  windowed?: ReadonlyMap<string, string>
}

/** Headings asked of files, by file: each file is read by those headings and the ones above them. */
type Headings = ReadonlyMap<string, ReadonlySet<string>>

/**
 * The comparison needs files it doesn't hold: it writes nothing, and the
 * reload runs again with them. `need` is the files it needs whole;
 * `headings`, the ones it needs for the headings it names (EA15b part 4c).
 */
class NeedFiles extends Error {
  constructor(
    readonly need: string[] | 'all',
    readonly headings: Headings = new Map(),
  ) {
    super(need === 'all' ? 'every file' : [...new Set([...need, ...headings.keys()])].join(', '))
  }
}

/** `id`'s heading asked of `file`, among `asks`. */
function askHeading(asks: Map<string, Set<string>>, file: string, id: string): void {
  const ids = asks.get(file)
  if (ids === undefined) asks.set(file, new Set([id]))
  else ids.add(id)
}

/** The files of `paths` outside `scope`'s, or none with no scope. */
function beyond(scope: ReadScope | undefined, paths: Iterable<string | null>): string[] {
  if (scope === undefined) return []
  return [...new Set([...paths].filter((p): p is string => p !== null && !scope.files.has(p)))]
}

/** A place in a parent's list: the block placed, and how (`home`, `link`, `ref`, `def`). */
interface Entry {
  block: string
  key: string
}

/** One version read by the load's walks. */
interface Read {
  blocks: OrgBlock[]
  trashed: Map<string, number>
  definitions: DefinitionHeading[]
  bindings: TagBindings
  tree: TreeStep[]
  /** Each heading of the tree, by id. */
  byId: Map<string, TreeBlock>
  /** Each definition, by id. */
  defs: Map<string, DefinitionHeading>
  /** Each parent's places, in order: an entry's index is its slot. */
  entries: Map<string, Entry[]>
  /** Each parent's places as one string a comparison reads. */
  lists: Map<string, string>
  /** Each block's places, in file order: the parents, as one string. */
  placesOf: Map<string, string>
  /** Each heading's index in the order a load inserts its block: the definitions, then the tree. */
  order: Map<string, number>
}

/**
 * What a load reads in `texts`, their times in `zone`, in pieces (EA15b
 * part 4b, step 7b): the text parsed a piece at a time, then the Trash's
 * grafted, the definitions and bindings, the tree, and the lists, with a
 * `yield` between each, so a reload in turns ends its task there.
 */
function* readSteps(texts: WorkspaceTexts, now: number, zone: string): Generator<void, Read, void> {
  const parsed = yield* parseInChunks(texts.text, zone)
  const grafted = graftTrash(parsed, parse(texts.trash, zone))
  yield
  const blocks = grafted.blocks
  const definitions = readDefinitions(blocks, now)
  const bindings = readBindings(blocks, new Set(grafted.trashed.keys()))
  yield
  const tree = readTree(blocks, definitionIds(definitions), now, zone)
  yield
  const byId = new Map<string, TreeBlock>()
  const entries = new Map<string, Entry[]>()
  const parents = new Map<string, string[]>()
  const order = new Map<string, number>()
  const place = (parentId: string, block: string, key: string) => {
    const list = entries.get(parentId)
    if (list === undefined) entries.set(parentId, [{ block, key }])
    else list.push({ block, key })
    const of = parents.get(block)
    if (of === undefined) parents.set(block, [parentId])
    else of.push(parentId)
  }
  // Pass 1 writes the definitions before the tree.
  for (const d of definitions) {
    order.set(d.id, order.size)
    place(PROPERTIES_BLOCK_ID, d.id, `def ${d.id}`)
  }
  for (const step of tree) {
    if (step.kind === 'link') {
      place(step.parentId, step.target, `${step.reference ? 'ref' : 'link'} ${step.target}`)
      continue
    }
    byId.set(step.id, step)
    if (!order.has(step.id)) order.set(step.id, order.size)
    if (step.slot !== null && step.parentId !== null) place(step.parentId, step.id, `home ${step.id}`)
  }
  yield
  return {
    blocks,
    trashed: grafted.trashed,
    definitions,
    bindings,
    tree,
    byId,
    defs: new Map(definitions.map(d => [d.id, d])),
    entries,
    lists: new Map([...entries].map(([k, list]) => [k, list.map(e => e.key).join('\n')])),
    placesOf: new Map([...parents].map(([k, list]) => [k, list.join('\n')])),
    order,
  }
}

/** What a heading's own rows are read from: everything but its level and its place. */
function ownOf(step: TreeBlock): string {
  const { level: _level, ...heading } = step.heading
  return JSON.stringify([heading, step.valueHeading, step.parentId === TAGS_BLOCK_ID, step.ownDate, step.dateAbove])
}

function defOf(d: DefinitionHeading): string {
  const { level: _level, ...heading } = d.heading
  return JSON.stringify(heading)
}

/** Each tag's bindings and required keys, as one string a comparison reads. */
function bindingsByTag(b: TagBindings): Map<string, string> {
  const out = new Map<string, string[]>()
  const add = (tag: string, entry: string) => {
    const list = out.get(tag)
    if (list === undefined) out.set(tag, [entry])
    else list.push(entry)
  }
  for (const x of b.bindings) add(x.tag, `${x.propertyId} ${x.position}`)
  for (const [tag, key] of b.required) add(tag, `required ${key}`)
  return new Map([...out].map(([tag, entries]) => [tag, entries.join('\n')]))
}

/** Whether two readings of the definitions name every key alike: the live ones, and those in the trash a field's id key names (backlog #1366). */
function sameFields(x: FieldLookups, y: FieldLookups): boolean {
  return sameNames(x.propDefNames, y.propDefNames) && sameNames(x.trashedDefNames, y.trashedDefNames)
}

/** Whether two maps of names by id hold the same pairs. */
function sameNames(x: ReadonlyMap<string, string>, y: ReadonlyMap<string, string>): boolean {
  return x.size === y.size && [...x].every(([id, name]) => y.get(id) === name)
}

/** Whether a heading's drawer keys (its values, hidden fields and view) name other fields under `y`. */
function keysReadDifferently(h: OrgBlock, x: FieldLookups, y: FieldLookups): boolean {
  const named = (l: FieldLookups, id: string | null) => (id === null ? null : `${id} ${l.propDefNames.get(id) ?? l.trashedDefNames.get(id) ?? ''}`)
  // A value's key names a live definition, or one in the trash by its id (`fieldOfKey`); a hidden mark names a live one alone.
  if (h.properties.some(([k]) => named(x, fieldOfKey(x, k)) !== named(y, fieldOfKey(y, k)))) return true
  if (h.hiddenKeys.some(k => named(x, resolveDrawerKey(k, x.propDefIds, x.propSlugToIds)) !== named(y, resolveDrawerKey(k, y.propDefIds, y.propSlugToIds)))) return true
  if (h.viewSort === null && h.viewGroup === null && h.viewShow === null) return false
  const view = (l: FieldLookups) => JSON.stringify(readDrawerView(h, key => resolveDrawerKey(key, l.propDefIds, l.propSlugToIds)))
  return view(x) !== view(y)
}

/**
 * Whether `parent`'s list spans files: Root's anchors, the Library's pages,
 * the Calendar's years and a year's months each start one.
 */
function spansFiles(parent: string, a: Read, b: Read): boolean {
  if (parent === ROOT_BLOCK_ID || parent === LIBRARY_BLOCK_ID || parent === DAYS_BLOCK_ID) return true
  return (a.byId.get(parent) ?? b.byId.get(parent))?.parentId === DAYS_BLOCK_ID
}

/** How many places the index holds under `parent` after the key `from` and before the key `to`, each null for the list's own end. */
function rowsBetween(db: Database, parent: string, from: string | null, to: string | null): number {
  const sql = `SELECT COUNT(*) FROM placements WHERE parent_id = ?${from === null ? '' : ' AND position > ?'}${to === null ? '' : ' AND position < ?'}`
  return statement(db, sql, { pluck: true }).get(parent, ...[from, to].filter((key): key is string => key !== null)) as number
}

/** The blocks the index places under `parent` after the key `from` and before the key `to`, each null for the list's own end. */
function blocksBetween(db: Database, parent: string, from: string | null, to: string | null): string[] {
  const sql = `SELECT block_id FROM placements WHERE parent_id = ?${from === null ? '' : ' AND position > ?'}${to === null ? '' : ' AND position < ?'}`
  return statement(db, sql, { pluck: true }).all(parent, ...[from, to].filter((key): key is string => key !== null)) as string[]
}

/** The rows a heading owns, besides its block and its places. */
const OWN_TABLES: ReadonlyArray<[table: string, column: string]> = [
  ['block_tags', 'block_id'],
  ['block_hidden_fields', 'block_id'],
  ['block_template_declines', 'block_id'],
  ['block_views', 'block_id'],
  ['block_search_queries', 'block_id'],
  ['block_trails', 'block_id'],
  ['tag_colors', 'tag_id'],
  ['tag_extends', 'tag_id'],
  ['tag_tasks', 'tag_id'],
  ['tag_clippings', 'tag_id'],
  ['tag_children', 'tag_id'],
  ['property_definitions', 'id'],
]

/**
 * Bring the index from what a load of `before` builds to what a load of
 * `after` builds, writing what differs. `opts` is the load's (the template
 * broadcast).
 */
export function reloadByHeading(db: Database, before: WorkspaceTexts, after: WorkspaceTexts, opts: ReloadOptions = {}): Reloaded {
  try {
    const plan = planReload(db, before, after, opts)
    return 'steps' in plan ? runPlan(db, plan) : plan
  } catch (err) {
    if (err instanceof NeedFiles) return { ok: false, reason: `the files read leave out ${err.message}`, need: err.need }
    throw err
  }
}

/**
 * A plan's writes in one go, in a transaction of their own: with the
 * foreign keys off, since a heading read anew is deleted and inserted, and
 * a cascade would take its places and its rows with it.
 */
function runPlan(db: Database, plan: ReloadPlan): Reloaded {
  db.pragma('foreign_keys = OFF')
  try {
    return db.transaction(() => runSteps(plan.steps))()
  } finally {
    db.pragma('foreign_keys = ON')
  }
}

/** The share of a plan's count its headings' own writes take; the passes after them, the rest. */
const WRITES_SHARE = 0.9
/** About how many pauses the passes take: their share of the count is spread over them. */
const PASSES = 16
/**
 * What a step holds of a long list or a long pass (EA15b part 4b): a slice
 * is as long as its longest step. A list's places dropped, and the blocks
 * whose places go in again in the file's order; the blocks the Library's
 * filing looks at; the blocks whose fields' sources and task fields are
 * settled; the stubs made.
 */
const LIST_STEP = 50
const PASS_STEP = 100
const SOURCES_STEP = 200
const STUBS_STEP = 50

/**
 * The two reads and the comparison of a reload by heading, and its writes
 * as steps still to run (EA15b part 4, step 7): the result itself where
 * nothing differs, or the texts are ones it can't take. It writes nothing.
 * The steps are run with the foreign keys off, inside a transaction their
 * caller holds, in one go (`reloadByHeading`) or a slice a tick; they yield
 * after each heading's rows are dropped, each list placed (a long one every
 * `LIST_STEP` places), each step of the tree written, and between the passes
 * and their chunks. A file the comparison needs and the texts leave out is
 * thrown for here, before any step exists (EA15b part 4b): the lists read
 * anew are planned from the index's places, and the places of a block
 * placed again and the texts linking a heading gone are asked for. A step
 * throws only for what its own writes reveal: a field renamed, a link a
 * heading read anew gained.
 */
export function planReload(db: Database, before: WorkspaceTexts, after: WorkspaceTexts, opts: ReloadOptions = {}): Reloaded | ReloadPlan {
  return drive(planReloadSteps(db, before, after, opts))
}

/** A generator of pieces driven to its end, in one task. */
function drive<T>(steps: Generator<void, T, void>): T {
  let at = steps.next()
  while (at.done !== true) at = steps.next()
  return at.value
}

/** Every so many headings, ids, lists or blocks, a piece of the comparison ends (EA15b part 4b, step 7b). */
const PIECE_HEADINGS = 2000
const PIECE_IDS = 500
const PIECE_LISTS = 50

/**
 * `planReload` in pieces (EA15b part 4b, step 7b): the two reads, each in
 * pieces of its own, and the comparison, with a `yield` every
 * `PIECE_HEADINGS` headings compared, every `PIECE_IDS` ids looked up in
 * the index or blocks placed again, and every `PIECE_LISTS` lists planned.
 * A reload in turns ends its task at each (`readTries`, `Turn`'s `part`);
 * the line it holds keeps the index as it was between them. Returns what
 * `planReload` returns, and throws what it throws.
 */
export function* planReloadSteps(db: Database, before: WorkspaceTexts, after: WorkspaceTexts, opts: ReloadOptions = {}): Generator<void, Reloaded | ReloadPlan, void> {
  const now = opts.now ?? Date.now()
  /** The files the texts hold, when they are some of the folder's. */
  const reads = opts.scope
  // The same texts: nothing to read. A rebuild behind the window whose
  // files nothing wrote while it built catches up so (§2).
  if (before.text === after.text && before.trash === after.trash) return { ok: true, headings: 0, lists: 0, changed: [], outside: 0, places: [] }
  // Both read in the zone the index read the files in, which the save
  // after writes them in (docs/plans/home-time-zone.md).
  const zone = readIndexZone(db)
  const b = yield* readSteps(before, now, zone)
  const a = yield* readSteps(after, now, zone)

  // A heading read with children left out is one heading, under one parent,
  // in both texts: otherwise its file is read whole (EA15b part 4).
  if (reads?.ajar !== undefined) {
    const need = new Set<string>()
    for (const [id, file] of reads.ajar) {
      const was = b.byId.get(id) ?? null
      const is = a.byId.get(id) ?? null
      if (b.defs.has(id) || a.defs.has(id)) need.add(file)
      else if (was === null || is === null || was.minted || is.minted || was.parentId !== is.parentId) need.add(file)
    }
    if (need.size > 0) throw new NeedFiles([...need])
  }

  // The index's ids are the ones `before` names: a heading there with none
  // would have one only the index knows.
  if (b.tree.some(s => s.kind === 'block' && s.minted) || b.definitions.some(d => d.heading.id === null)) {
    return { ok: false, reason: 'the text the index holds has a heading with no id' }
  }
  for (const id of ANCHOR_IDS) {
    if ((b.byId.has(id) || b.defs.has(id)) && !a.byId.has(id) && !a.defs.has(id)) {
      return { ok: false, reason: `an anchor's heading went (${id})` }
    }
  }

  // What differs: headings whose own rows read differently, came or went.
  const own = new Set<string>()
  const went = new Set<string>()
  let compared = 0
  for (const [id, step] of a.byId) {
    const was = b.byId.get(id)
    if (step.minted || was === undefined || ownOf(was) !== ownOf(step)) own.add(id)
    if (++compared % PIECE_HEADINGS === 0) yield
  }
  for (const [id, d] of a.defs) {
    const was = b.defs.get(id)
    if (was === undefined || defOf(was) !== defOf(d)) own.add(id)
  }
  for (const id of [...b.byId.keys(), ...b.defs.keys()]) {
    if (!a.byId.has(id) && !a.defs.has(id)) went.add(id)
  }
  // A heading that stopped or started being a definition reads anew.
  for (const id of a.byId.keys()) if (b.defs.has(id)) own.add(id)
  for (const id of a.defs.keys()) if (b.byId.has(id)) own.add(id)

  // A heading the read files gained that the index holds in a file they
  // leave out: a copy, and which of the two keeps the id reads both files.
  // One they lost that the index holds in a file they leave out is still
  // there: a year the trash's entry made from its day, which the folder
  // holds by a month the read leaves out (EA12c), reads that month.
  if (reads !== undefined) {
    const gained = [...own].filter(id => a.byId.get(id)?.minted !== true && !b.byId.has(id) && !b.defs.has(id))
    const files: Array<string | null> = []
    let looked = 0
    for (const id of [...gained, ...went]) {
      files.push(reads.where.headingFile(id))
      if (++looked % PIECE_IDS === 0) yield
    }
    const need = beyond(reads, files)
    // One gained that the index holds in the part of a file the texts leave
    // out: a copy too, and that file is read whole (EA15b part 4).
    for (const id of gained) {
      const file = reads.where.headingFile(id)
      if (file !== null && reads.parts?.has(file) === true) need.push(file)
      if (++looked % PIECE_IDS === 0) yield
    }
    if (need.length > 0) throw new NeedFiles([...new Set(need)])
  }

  const lists = new Set<string>()
  for (const [parent, entries] of a.lists) if (b.lists.get(parent) !== entries) lists.add(parent)
  for (const parent of b.lists.keys()) if (!a.lists.has(parent)) lists.add(parent)

  // What the text changed itself, before what a rename reaches, as the
  // toast counts it: a heading typed with no id is its parent's change.
  const outside = new Set([...[...own].filter(id => a.byId.get(id)?.minted !== true), ...went, ...lists])

  const tagsBefore = bindingsByTag(b.bindings)
  const tagsAfter = bindingsByTag(a.bindings)
  const tags = new Set<string>()
  for (const [tag, entries] of tagsAfter) if (tagsBefore.get(tag) !== entries) tags.add(tag)
  for (const tag of tagsBefore.keys()) if (!tagsAfter.has(tag)) tags.add(tag)

  // A tag is named by its heading: one renamed, come or gone changes what
  // every `:EXTENDS:` and `:CHILDREN:` naming it reads.
  const tagNames = new Set<string>()
  for (const [id, step] of b.byId) {
    if (step.parentId === TAGS_BLOCK_ID && (own.has(id) || went.has(id))) tagNames.add(step.heading.content)
  }
  for (const [id, step] of a.byId) {
    if (step.parentId === TAGS_BLOCK_ID && own.has(id)) tagNames.add(step.heading.content)
  }
  if (tagNames.size > 0) {
    for (const [id, step] of a.byId) {
      if (step.parentId !== TAGS_BLOCK_ID) continue
      const h = step.heading
      if (h.extends.some(n => tagNames.has(n)) || (h.tagChildren !== null && tagNames.has(h.tagChildren))) own.add(id)
    }
  }

  const trashChanged = [...a.trashed].some(([id, at]) => b.trashed.get(id) !== at) || [...b.trashed.keys()].some(id => !a.trashed.has(id))
  // The preamble is home.org's top: a read without it leaves the index's.
  const readsPreamble = reads === undefined || reads.files.has(HOME_FILE)
  const preamble = parsePreamble(after.text)

  if (own.size === 0 && went.size === 0 && lists.size === 0 && tags.size === 0 && !trashChanged && preamble === parsePreamble(before.text)) {
    return { ok: true, headings: 0, lists: 0, changed: [], outside: 0, places: [] }
  }

  // Each list read anew, planned from the index as it stands, before any
  // write (EA15b part 4b): nothing a step writes before the lists changes
  // `placements`. A list keeps its places at its start and its end that read
  // alike, and writes the ones between, each keeping its id, at keys between
  // its neighbours: a row added to a long list writes one place. A list the
  // index holds otherwise than the text is written whole. A file a list
  // needs is asked for here, so no write is rolled back for it.
  const listWrites: Array<{ parent: string; middle: Array<{ id: string; block: string }>; at: Map<number, string> }> = []
  /** Pages of a list that spans files, left out of a file read in part, that the index holds between a list write's two neighbours: asked by heading. */
  const runAsks = new Map<string, Set<string>>()
  /** Blocks placed again: a list's middle, before and after. */
  const placed = new Set<string>()
  {
    const placeOf = statement(db, 'SELECT id, position FROM placements WHERE parent_id = ? AND block_id = ?')
    const placesUnder = statement(db, 'SELECT id, block_id FROM placements WHERE parent_id = ?')
    let planned = 0
    for (const parent of lists) {
      if (planned++ > 0 && planned % PIECE_LISTS === 1) yield
      // A list the texts hold in part is never written: its file is read whole.
      if (reads?.ajar?.has(parent) === true) throw new NeedFiles([present(reads.ajar.get(parent))])
      const was = b.entries.get(parent) ?? []
      const is = a.entries.get(parent) ?? []
      let start = 0
      let end = 0
      while (start < was.length && start < is.length && present(was[start]).key === present(is[start]).key) start++
      while (end < was.length - start && end < is.length - start && present(was[was.length - 1 - end]).key === present(is[is.length - 1 - end]).key) end++
      // The rows the index holds for the text's neighbours and middle, each
      // found by its block: a block is under a parent once. A text that
      // names a block twice in the list is written whole too: a load keeps
      // the block's last place there, each place written over the one
      // before (`uq_placements_block_parent`), and a middle written alone
      // kept the place it wrote (a8355de3, a trail's row placed again).
      let between: string[] | null = null
      let middle: Array<{ id: string; block: string }> = []
      if (new Set(was.map(e => e.block)).size === was.length && new Set(is.map(e => e.block)).size === is.length) {
        const row = (block: string) => placeOf.get(parent, block) as { id: string; position: string } | undefined
        const lo = start > 0 ? row(present(was[start - 1]).block) : null
        const hi = end > 0 ? row(present(was[was.length - end]).block) : null
        const rows = was.slice(start, was.length - end).map(e => ({ block: e.block, row: row(e.block) }))
        if (lo !== undefined && hi !== undefined && rows.every(r => r.row !== undefined)) {
          try {
            between = generateNKeysBetween(lo?.position ?? null, hi?.position ?? null, is.length - start - end)
            middle = rows.map(r => ({ id: present(r.row).id, block: r.block }))
          } catch { // why: neighbours out of order have no keys between them; with between null the list is written whole, or its files read whole, just below.
            between = null
          }
          // A list read by its window writes the rows between its two
          // neighbours, which have to be the text's middle and no others. A
          // Trash entry grafted into the window can stand elsewhere in the
          // whole list (after a row the window leaves out, or last, past
          // the rows after the window), and the list's start or end then
          // reads past a neighbour. A list that spans files is written
          // between neighbours whatever the other files place there.
          if (between !== null && reads?.windowed?.has(parent) === true && !spansFiles(parent, a, b)) {
            const from = lo?.position ?? null
            const to = hi?.position ?? null
            const inside = rows.every(r => (from === null || present(r.row).position > from) && (to === null || present(r.row).position < to))
            if (!inside || rowsBetween(db, parent, from, to) !== rows.length) between = null
          }
          // A list that spans files is written between its two neighbours
          // whatever the files left out place there. A file read in part is
          // another matter: a page of it the index holds between the two
          // neighbours, that the texts leave out, is asked for by its
          // heading, so the rows written are a run of that file's pages
          // (EA15b part 4d, F15). Pages made in one minute stand in the
          // order a load makes their blocks, which the pages left out would
          // not say.
          if (between !== null && reads?.parts !== undefined && reads.parts.size > 0 && spansFiles(parent, a, b)) {
            const from = lo?.position ?? null
            const to = hi?.position ?? null
            const inMiddle = new Set(rows.map(r => r.block))
            // Only where a row that stays is placed again: rows that come or go alone leave every other where it is.
            const stays = is.slice(start, is.length - end).some(e => inMiddle.has(e.block))
            if (stays && rowsBetween(db, parent, from, to) !== rows.length) {
              let looked = 0
              for (const id of blocksBetween(db, parent, from, to)) {
                if (looked++ > 0 && looked % PIECE_IDS === 1) yield
                if (inMiddle.has(id) || a.order.has(id) || b.order.has(id)) continue
                const file = reads.where.headingFile(id)
                if (file !== null && reads.parts.has(file)) askHeading(runAsks, file, id)
              }
            }
          }
        }
      }
      // A list read by its window is never written whole, which would drop
      // the children the window leaves out: its file is read whole.
      if (between === null && reads?.windowed?.has(parent) === true) throw new NeedFiles([present(reads.windowed.get(parent))])
      // Otherwise, written whole: the files a read leaves out place rows
      // in Root's, the Library's, the Calendar's and a year's lists too.
      if (between === null && reads !== undefined && spansFiles(parent, a, b)) throw new NeedFiles('all')
      if (between === null) {
        start = 0
        end = 0
        middle = (placesUnder.all(parent) as Array<{ id: string; block_id: string }>).map(r => ({ id: r.id, block: r.block_id }))
      }
      for (const r of middle) placed.add(r.block)
      const at = new Map<number, string>()
      for (let slot = start; slot < is.length - end; slot++) {
        at.set(slot, between === null ? indexToKey(slot) : present(between[slot - start]))
        placed.add(present(is[slot]).block)
      }
      listWrites.push({ parent, middle, at })
    }
  }

  // A block in several places is written in full at the one inserted
  // first, which after a load is the first in the file
  // (`serialize-data.ts`, `setCanonical`): its places go in again in the
  // file's order wherever that order changed, or one was placed again.
  const reorder = new Set<string>()
  for (const [id, parents] of a.placesOf) {
    if (parents.includes('\n') && (b.placesOf.get(id) !== parents || placed.has(id))) reorder.add(id)
  }
  /**
   * What a block placed again needs read: its other places are in files the
   * read leaves out, and its places' order says which one writes its
   * heading, unless the Library holds it, whose place does whatever their
   * order. Each such place is asked by heading (EA15b part 4c): its file is
   * cut down to the block's line there and the headings above it. So are
   * a place in the part of a file the texts leave out, and the file of its
   * heading, when it lives in a field and the texts hold no heading of it:
   * the part is cut again with the block kept, its line or its heading.
   */
  const placedNeeds = function* (): Generator<void, Map<string, Set<string>>, void> {
    const need = new Map<string, Set<string>>()
    if (reads === undefined) return need
    let looked = 0
    for (const id of new Set([...reorder, ...placed])) {
      if (looked++ > 0 && looked % PIECE_IDS === 1) yield
      // The Library holds it still: the text found places it there, or
      // the index does at a place the texts leave out. A place the text
      // Aleph wrote shows and the text found doesn't is gone (F13).
      const inLibraryNow =
        a.placesOf.get(id)?.split('\n').includes(LIBRARY_BLOCK_ID) === true ||
        (reads.where.inLibrary(id) && b.placesOf.get(id)?.split('\n').includes(LIBRARY_BLOCK_ID) !== true)
      if (inLibraryNow) continue
      for (const file of beyond(reads, reads.where.placeFiles(id))) askHeading(need, file, id)
      // A place the index holds in the part of a file the texts leave
      // out, under a parent neither text shows it under: a heading left
      // out, or a list's window that leaves the place out (`windowed`).
      if (reads.parts !== undefined) {
        const held = new Set([...(b.placesOf.get(id)?.split('\n') ?? []), ...(a.placesOf.get(id)?.split('\n') ?? [])])
        for (const place of reads.where.placeParents(id)) {
          if (place.file !== null && reads.parts.has(place.file) && !held.has(place.parent)) askHeading(need, place.file, id)
        }
      }
      // Its heading, where neither text holds it and no place of its own
      // leads to it: a value's node, written under its first holder
      // (docs/plans/fields-as-rows.md), in a file the read leaves out or in
      // the part of one the texts leave out. A place makes it a page the
      // Library may file, and pages made in one minute stand there in the
      // order a load makes their blocks, which its heading's place says.
      if (!a.order.has(id) && !b.order.has(id)) {
        const file = reads.where.headingFile(id)
        if (file !== null && (!reads.files.has(file) || reads.parts?.has(file) === true)) askHeading(need, file, id)
      }
    }
    return need
  }
  // Asked before any write, and once (EA15b part 4b): after the headings
  // gone are dropped, a page among them reads as made at no time, and a
  // place under it as one in a file of 1970, which nothing needs.
  {
    const need = yield* placedNeeds()
    for (const [file, ids] of runAsks) for (const id of ids) askHeading(need, file, id)
    // And the texts that link a heading gone, which the stub pass reads
    // once the heading's row went (`settleNamedSteps`): a text in a file
    // the read leaves out, or in one read in part, asked by its heading.
    if (reads !== undefined && went.size > 0) {
      const linkers = statement(
        db,
        "SELECT l.source_id FROM block_links l WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block' AND l.source_id NOT IN (SELECT block_id FROM trash)",
        { pluck: true },
      )
      let looked = 0
      for (const id of went) {
        if (looked++ > 0 && looked % PIECE_IDS === 1) yield
        for (const source of linkers.all(id) as string[]) {
          if (a.order.has(source) || went.has(source)) continue
          const file = reads.where.headingFile(source)
          if (file !== null && (!reads.files.has(file) || reads.parts?.has(file) === true)) askHeading(need, file, source)
        }
      }
    }
    if (need.size > 0) throw new NeedFiles([], need)
  }

  const size = own.size + went.size
  // How far the writes have got, in headings of `size`: one gone counts
  // once its rows are dropped, one read anew half then and half once it is
  // written, and the passes take the rest.
  const units = Math.max(1, went.size + 2 * own.size)
  let unitsDone = 0
  const done = () => Math.min(size, Math.floor((size * WRITES_SHARE * Math.min(unitsDone, units)) / units))
  const steps = (function* (): Generator<number, Reloaded, void> {
    // How each drawer key reads now, before a definition changes.
    const fieldsBefore = readFieldLookups(db)
    const preambleNow = db.prepare('SELECT text FROM org_preamble WHERE id = 1').pluck().get() as string | undefined
    if (readsPreamble && (preambleNow ?? '') !== preamble) {
      db.prepare('DELETE FROM org_preamble').run()
      if (preamble !== '') db.prepare('INSERT INTO org_preamble (id, text) VALUES (1, ?)').run(preamble)
    }

    // The trash's entries, as the trash file and the org file give them.
    const unseed = db.prepare('DELETE FROM trash WHERE block_id = ?')
    for (const id of b.trashed.keys()) if (!a.trashed.has(id)) unseed.run(id)
    const seed = db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)')
    for (const [id, at] of [...a.trashed].reverse()) if (b.trashed.get(id) !== at) seed.run(id, at)

    // Each heading read anew loses the rows it had; one gone, its block too.
    const valuesOf = db.prepare(
      'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?',
    ).pluck()
    const unplaced = db.prepare('SELECT NOT EXISTS (SELECT 1 FROM placements WHERE block_id = ?)').pluck()
    const dropValues = db.prepare('DELETE FROM block_property_values WHERE property_id IN (SELECT id FROM block_properties WHERE block_id = ?)')
    const dropFields = db.prepare('DELETE FROM block_properties WHERE block_id = ?')
    const dropBlock = db.prepare('DELETE FROM blocks WHERE id = ?')
    // The Library's view is the folder's settings', which no file reads anew (EA12c).
    const drops = OWN_TABLES.map(([table, column]) =>
      db.prepare(`DELETE FROM ${table} WHERE ${column} = ?${table === 'block_views' ? ` AND ${column} <> '${LIBRARY_BLOCK_ID}'` : ''}`),
    )
    // A heading in a file the read leaves out is a heading too: a value's,
    // written under a holder there (FD5).
    const isHeading = (id: string) =>
      a.byId.has(id) ||
      a.defs.has(id) ||
      b.byId.has(id) ||
      b.defs.has(id) ||
      beyond(reads, [reads?.where.headingFile(id) ?? null]).length > 0 ||
      // One in the part of a file the texts leave out.
      (reads?.parts !== undefined && reads.parts.has(reads.where.headingFile(id) ?? ''))
    const dropped = new Set<string>()
    // What a heading read anew named before: the passes look at those too.
    const linksOf = db.prepare("SELECT target FROM block_links WHERE source_kind = 'block' AND source_id = ?").pluck()
    const tagsOf = db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck()
    const namedBefore = new Set<string>()
    // The text of each value's node dropped below, which has no heading to
    // read it from again: its values' labels are stored empty since E22, so
    // the stub made again takes its name from here (F7, EA15b part 2d). And
    // the name of each heading gone, as a value's line writes it.
    const nameBefore = new Map<string, string>()
    const contentOf = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
    // The name each heading read anew had, as a value shows it: a heading
    // is deleted and inserted, so the trigger that lists a renamed node
    // never fires for it (F6, EA15b part 2d).
    const nameOf = db.prepare('SELECT content, kind FROM blocks WHERE id = ?')
    const wasNamed = new Map<string, string>()
    const carriedBefore = new Set<string>()
    const dropOwn = (id: string) => {
      if (dropped.has(id)) return
      dropped.add(id)
      for (const t of linksOf.all(id) as string[]) namedBefore.add(t)
      for (const t of tagsOf.all(id) as string[]) carriedBefore.add(t)
      // A whole-line value's block is the load's own, made again with the value.
      for (const ref of valuesOf.all(id) as Array<string | null>) {
        if (ref !== null) namedBefore.add(ref)
        if (ref !== null && !isHeading(ref) && unplaced.get(ref) === 1) {
          const content = contentOf.get(ref)
          if (typeof content === 'string' && !nameBefore.has(ref)) nameBefore.set(ref, content)
          dropBlock.run(ref)
        }
      }
      dropValues.run(id)
      dropFields.run(id)
      for (const drop of drops) drop.run(id)
      if (a.byId.has(id)) {
        const had = nameOf.get(id) as { content: string; kind: string | null } | undefined
        if (had !== undefined) wasNamed.set(id, nodeValueLabel(had.content, had.kind))
      } else if (!a.defs.has(id) && !nameBefore.has(id)) {
        // A heading gone that a value still names is made again as a load
        // makes it, from its holder's line: a value's node written under its
        // first holder, deleted there, while another holder's line names it
        // (docs/plans/fields-as-rows.md). That line holds the name Aleph
        // wrote, and its label is stored empty, so the name is kept here.
        const name = writtenName(db, id)
        if (name !== null) nameBefore.set(id, name)
      }
      dropBlock.run(id)
    }
    for (const id of went) {
      dropOwn(id)
      unitsDone++
      yield done()
    }
    for (const id of own) {
      if (!a.defs.has(id) && !b.defs.has(id)) continue
      dropOwn(id)
      unitsDone++
      yield done()
    }
    // A heading gone leaves its places to its parents' lists: one the text
    // still lists it in (a placement line) keeps it, as a load does.

    // Each list read anew loses the places between its start and its end
    // that read alike (`listWrites`, planned before any write), a few a step.
    const kept = new Map<string, string>()
    const keys = new Map<string, Map<number, string>>()
    const dropPlace = db.prepare('DELETE FROM placements WHERE id = ?')
    for (const list of listWrites) {
      let left = 0
      for (const r of list.middle) {
        kept.set(`${r.block} ${list.parent}`, r.id)
        dropPlace.run(r.id)
        if (++left % LIST_STEP === 0) yield done()
      }
      keys.set(list.parent, list.at)
      yield done()
    }
    const scope: TreeScope = {
      own: id => own.has(id),
      place: (parent, slot) => keys.get(parent)?.get(slot) ?? null,
      placementId: (blockId, parentId) => {
        const key = `${blockId} ${parentId}`
        const id = opts.placementId?.(blockId, parentId) ?? kept.get(key)
        if (id === undefined) return randomUUID()
        kept.delete(key)
        return id
      },
    }

    writeDefinitions(db, a.definitions, now, scope)
    for (const id of own) if (a.defs.has(id)) unitsDone++
    if (tags.size > 0) {
      const dropTag = db.prepare('DELETE FROM tag_properties WHERE tag = ?')
      for (const tag of tags) dropTag.run(tag)
      writeBindings(db, a.bindings, now, tags)
    }
    const fields = readFieldLookups(db)
    // A field renamed, come or gone changes what a drawer key names: each
    // heading whose keys read differently now is read anew, in every file.
    if (!sameFields(fieldsBefore, fields) && reads !== undefined) throw new NeedFiles('all')
    if (!sameFields(fieldsBefore, fields)) {
      for (const [id, step] of a.byId) {
        if (!own.has(id) && keysReadDifferently(step.heading, fieldsBefore, fields)) own.add(id)
      }
    }
    for (const id of own) {
      if (dropped.has(id)) continue
      dropOwn(id)
      unitsDone++
      yield done()
    }

    const lookups: TreeLookups = { ...fields, pendingExtends: [] as PendingExtends[], pendingTagTasks: [], pendingChildren: [] as PendingChildren[] }
    for (const step of writeTreeSteps(db, a.tree, now, lookups, scope)) {
      if (step.kind === 'block' && own.has(step.id)) unitsDone++
      yield done()
    }
    writeTagFieldSettings(db, a.definitions, scope)

    // A node renamed outside Aleph is listed with the name it had, as the
    // trigger lists one an update renames: its holders' files catch up
    // once the writes pause (F6, EA15b part 2d).
    for (const [id, was] of wasNamed) {
      const has = nameOf.get(id) as { content: string; kind: string | null } | undefined
      if (has !== undefined && nodeValueLabel(has.content, has.kind) !== was) listBehind(db, id, was)
    }
    // A label read anew for a value naming a listed node, one of the names
    // its holders' files may still hold, follows the node (case A).
    followBehind(db, behindNote(db), now, own)

    // The places of a block in several, in the file's order.
    if (reorder.size > 0) {
      const of = db.prepare('SELECT * FROM placements WHERE block_id = ? ORDER BY rowid')
      const drop = db.prepare('DELETE FROM placements WHERE id = ?')
      let looked = 0
      for (const id of reorder) {
        if (looked > 0 && looked % LIST_STEP === 0) yield done()
        looked++
        const rows = of.all(id) as Array<Record<string, unknown> & { parent_id: string }>
        const order = present(a.placesOf.get(id)).split('\n')
        const rank = (r: { parent_id: string }) => {
          const i = order.indexOf(r.parent_id)
          return i === -1 ? order.length : i
        }
        const sorted = rows.map((r, i) => ({ r, i })).sort((x, y) => rank(x.r) - rank(y.r) || x.i - y.i).map(e => e.r)
        if (sorted.every((r, i) => r === rows[i])) continue
        for (const r of rows) drop.run(r['id'])
        for (const r of sorted) {
          const cols = Object.keys(r)
          statement(db, `INSERT INTO placements (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map(c => r[c]))
        }
      }
    }

    const written = Math.floor(size * WRITES_SHARE)
    let passes = 0
    for (const _ of settleSteps(db, now, opts, {
      a,
      b,
      own,
      went,
      lists,
      placed,
      tags,
      named: namedBefore,
      names: nameBefore,
      tagsBefore: carriedBefore,
      trashMoved: new Set([...a.trashed.keys(), ...b.trashed.keys()].filter(id => a.trashed.get(id) !== b.trashed.get(id))),
      lookups,
      scope: reads,
    })) {
      passes = Math.min(passes + 1, PASSES)
      yield written + Math.floor(((size - written) * passes) / PASSES)
    }
    return { ok: true, headings: own.size + went.size, lists: lists.size, changed: [...own, ...went], outside: outside.size, places: placesOf(a, b, own, went, lists) }
  })()
  return { size, steps }
}

/**
 * The rows that hold what a reload changed (the toast's "Show what
 * changed", your answer of 2026-11-13): for each row that came, changed or
 * went, the nearest row above it that was there before, with how many it
 * holds; a list only reordered, one.
 */
function placesOf(a: Read, b: Read, own: ReadonlySet<string>, went: ReadonlySet<string>, lists: ReadonlySet<string>): Array<{ id: string; rows: number }> {
  const places = new Map<string, number>()
  const there = (id: string) => b.byId.has(id)
  const holder = (id: string, scan: Read): string | null => {
    let parent = scan.byId.get(id)?.parentId ?? null
    while (parent !== null && !there(parent)) parent = a.byId.get(parent)?.parentId ?? null
    return parent
  }
  for (const id of own) {
    const at = holder(id, a)
    if (at !== null) places.set(at, (places.get(at) ?? 0) + 1)
  }
  for (const id of went) {
    const at = holder(id, b)
    if (at !== null) places.set(at, (places.get(at) ?? 0) + 1)
  }
  for (const parent of lists) if (there(parent) && a.byId.has(parent) && !places.has(parent)) places.set(parent, 1)
  return [...places].map(([id, rows]) => ({ id, rows }))
}

/** What a reload wrote, for the passes after it. */
interface Touched {
  a: Read
  b: Read
  /** Headings whose own rows were written. */
  own: ReadonlySet<string>
  went: ReadonlySet<string>
  /** Parents whose lists were written. */
  lists: ReadonlySet<string>
  /** Blocks placed again, before and after. */
  placed: ReadonlySet<string>
  /** Tags whose bindings were written, by name. */
  tags: ReadonlySet<string>
  /** What the headings read anew linked to or held as values before. */
  named: ReadonlySet<string>
  /** The text of each value's node the reload dropped with a holder read anew, which no heading gives back (F7), and the name of each heading gone. */
  names: ReadonlyMap<string, string>
  /** The tags they carried before. */
  tagsBefore: ReadonlySet<string>
  /** Trash entries that came, went or moved. */
  trashMoved: ReadonlySet<string>
  lookups: TreeLookups
  scope: ReadScope | undefined
}

/**
 * The load's repair passes (`runRepairPasses`), each over what the reload
 * touched, in the order a load makes its rows: the file's. Each pass's own
 * code runs, taking the ids it looks at (`among`). As steps (EA15b part 4,
 * step 7): it yields between two passes, and inside the broadcast between
 * two tags, so a reload of many headings can pause there. A pass that is a
 * loop over the blocks touched, one block's work reading nothing of the
 * next's, runs a chunk a step (EA15b part 4b): the stubs, the fields'
 * sources and the task fields, the Library's refile and its filing. The
 * others run whole.
 */
function* settleSteps(db: Database, now: number, opts: Pick<LoadOptions, 'syncTagTemplate'>, t: Touched): Generator<void, void, void> {
  const { a, b } = t
  const ctx = { db, requestOrgSync: () => {} }
  // In the order a load inserts them; what the passes made, after, as made.
  const rank = (id: string) => a.order.get(id) ?? Number.MAX_SAFE_INTEGER
  const inOrder = (ids: Iterable<string>) => [...new Set(ids)].map((id, i) => ({ id, i })).sort((x, y) => rank(x.id) - rank(y.id) || x.i - y.i).map(e => e.id)
  const written = inOrder([...t.own, ...t.placed])
  const tagsUnder = () => new Set(db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck().all(TAGS_BLOCK_ID) as string[])

  // What the trash holds, before the passes read it, as a load settles it
  // first: when the reload wrote where the trash is.
  const inTrash = db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck()
  const nearTrash = t.trashMoved.size > 0 || [...t.own, ...t.went, ...t.placed, ...t.lists].some(id => inTrash.get(id) !== undefined)
  if (nearTrash) settleTrashHeld(db)
  yield

  // 1a, 1b: the tags each tag extends, its child tag and its task setting,
  // for the tags read anew. A name no tag has makes one.
  const tagsAtStart = tagsUnder()
  loadTagExtends(db, t.lookups.pendingExtends, now)
  loadTagChildren(db, t.lookups.pendingChildren, now)
  writeTagTasks(db, t.lookups.pendingTagTasks)
  const madeTags = [...tagsUnder()].filter(id => !tagsAtStart.has(id))
  yield

  // 2, 3: template marks with no source, and empty copies nothing was built on.
  clearOrphanTemplateMarks(db, [...t.own])
  const parentsOfMoved = [...t.trashMoved].flatMap(id => (a.placesOf.get(id) ?? b.placesOf.get(id) ?? '').split('\n').filter(Boolean))
  trashTemplateGhosts(db, now, [...written, ...t.lists, ...t.named, ...parentsOfMoved])
  yield

  // The tags whose blocks, containers, bindings or Template the reload
  // wrote, by name: and above a block read anew, the tag whose Template
  // holds it.
  const tagBlocks = new Set<string>(madeTags)
  const changedTags = new Set<string>(t.tags)
  const templates = new Set<string>()
  const above = (r: Read, id: string) => r.byId.get(id)?.parentId ?? (r.defs.has(id) ? PROPERTIES_BLOCK_ID : null)
  for (const id of [...t.own, ...t.went, ...t.placed, ...t.lists]) {
    for (const r of [a, b]) {
      let x: string | null = id
      let child: string | null = null
      for (let depth = 0; x !== null && depth < 64; depth++) {
        const parent = above(r, x)
        if (parent === TAGS_BLOCK_ID) {
          tagBlocks.add(x)
          const name = r.byId.get(x)?.heading.content
          if (name !== undefined) {
            changedTags.add(name)
            if (child !== null && r.byId.get(child)?.heading.kind === TEMPLATE_KIND) templates.add(name)
          }
          break
        }
        child = x
        x = parent
      }
    }
  }

  // 3b, 3b': each such tag's containers, and every tag's colour.
  ensureTagContainers(db, now, [...tagBlocks])
  ensureTagColors(db)
  yield

  // 4. The broadcast: a tag whose Template changed reaches every block it
  // reaches; any other tag, the blocks read anew that carry it, and the
  // carriers above a template copy read anew, whose missing rows come back.
  const carriers = new Set<string>([...t.own, ...t.placed, ...t.lists])
  for (const id of [...t.own, ...t.placed, ...t.lists, ...t.went]) {
    for (const r of [a, b]) {
      let x: string | undefined = id
      for (let depth = 0; x !== undefined && r.byId.get(x)?.heading.templateTag != null && depth < 64; depth++) {
        x = r.byId.get(x)?.parentId ?? undefined
      }
      if (x !== undefined) carriers.add(x)
    }
  }
  for (const name of changedTags) for (const id of blocksAtOrBelow(db, name)) carriers.add(id)
  const carried = db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck()
  const broadcast = new Set<string>([...templates, ...t.tagsBefore])
  for (const id of carriers) {
    for (const tag of carried.all(id) as string[]) for (const l of lineageOf(db, tag)) broadcast.add(l.tag)
  }
  for (const name of changedTags) broadcast.add(name)
  if (opts.syncTagTemplate !== undefined) {
    // In the load's order, by name.
    for (const tag of [...broadcast].sort()) {
      // A tag no block carries, and none below it: the load runs the tags
      // carried, and the ones above them, and makes a tag block for each.
      const reach = blocksAtOrBelow(db, tag)
      if (reach.length === 0) continue
      const targets = templates.has(tag) ? reach : reach.filter(id => carriers.has(id))
      syncTagTemplate(ctx, tag, now, inOrder(targets))
      yield
    }
  }
  yield

  // 5, 6: a block named with no heading gets a row, in the order a load
  // meets its first link; one nothing names any more goes.
  const stubs = yield* settleNamedSteps(db, now, a, inOrder([...linksIn(db, written), ...t.went, ...t.named]), t.scope, t.names)
  yield

  // 8, 8b: each field row's source, and a task its mapped field disagrees
  // with: every block's sources first, then every block's task fields.
  const sourced = inOrder([...t.own, ...[...changedTags].flatMap(name => blocksAtOrBelow(db, name))])
  for (let at = 0; at < sourced.length; at += SOURCES_STEP) {
    settleStoredSources(db, sourced.slice(at, at + SOURCES_STEP))
    yield
  }
  for (let at = 0; at < sourced.length; at += SOURCES_STEP) {
    reconcileTaskFieldsAtLoad(db, now, sourced.slice(at, at + SOURCES_STEP))
    yield
  }
  yield

  // 10: a block twice under one parent.
  collapseDuplicatePlacements(db, [...t.lists])

  // 12, 13, 13b: schema and calendar blocks out of the Library, and the
  // calendar's lists in date order.
  const touched = [...written, ...stubs]
  dropSchemaBlocksFromLibrary(db, touched)
  dropCalendarBlocksFromLibrary(db, touched)
  const calendar: Array<{ parentId: string; depth: number }> = []
  for (const parent of t.lists) {
    if (parent === DAYS_BLOCK_ID) calendar.push({ parentId: parent, depth: 1 })
    else {
      const step = a.byId.get(parent)
      if (step?.ownDate != null) calendar.push({ parentId: parent, depth: step.parentId === DAYS_BLOCK_ID ? 2 : 3 })
    }
  }
  if (calendar.length > 0) sortCalendar(db, calendar)
  yield

  // 13c: the clone repairs. The first reads its days from the blocks touched up (E56).
  convertDayClonesToLinks(db, touched)
  yield
  // A row holding one link is refused while its parent holds the node, or
  // holds it inside itself: a node placed again, or a row moved, can lift
  // that for a row the reload didn't write.
  const moved = [...t.placed].flatMap(id => subtree(db, id))
  convertSoleLinkWrappers(db, [...touched, ...t.lists, ...t.named, ...soleLinksTo(db, [...t.placed]), ...moved])
  yield

  // 14a: date values.
  settleDateValues(db, [...t.own])
  yield

  // 15: the Library in the order its pages were made: a page the text placed
  // in it goes to its creation's place, as the filing places one, and the
  // rest stay where the list had them. First, so the filing finds every page
  // in that order: a page the text put among pages made later would leave it
  // no key between its time's neighbours.
  if (t.lists.has(LIBRARY_BLOCK_ID)) yield* refileInLibrarySteps(db, [...t.placed])
  yield
  // 15b: the Library's filing.
  // Only blocks with a row: the load files what its rows hold, and a place
  // whose heading went keeps no row (a load writes it as an empty heading).
  const hasRow = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  // And the nodes its fields hold now: a field holding a node with a row
  // files it (docs/plans/exact-clones.md, revised 2026-11-19).
  const filing = inOrder([...written, ...t.named, ...linksIn(db, written), ...valueTargets(db, [...written]), ...stubs, ...madeTags, ...[...t.trashMoved].flatMap(id => subtree(db, id))])
  yield* reconcileFilingInOrderSteps(db, filing.filter(id => hasRow.get(id) !== undefined), PASS_STEP)
  yield

  // 16: what the trash holds, after the places the passes changed.
  if (nearTrash) settleTrashHeld(db)

  seedIfNeeded(db)
}

/** A block and every block placed under it, at any depth. */
function subtree(db: Database, root: string): string[] {
  const out: string[] = []
  const kids = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ?', { pluck: true })
  const seen = new Set<string>()
  const walk = [root]
  while (walk.length > 0) {
    const id = present(walk.pop())
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
    for (const k of kids.all(id) as string[]) walk.push(k)
  }
  return out
}

/** The rows whose whole text is one link to one of `targets`. */
function soleLinksTo(db: Database, targets: readonly string[]): string[] {
  if (targets.length === 0) return []
  return db
    .prepare(
      "SELECT source_id FROM block_links WHERE target IN (SELECT value FROM json_each(?)) AND source_kind = 'block' AND sole = 1 AND kind IN ('id', 'ref')",
    )
    .pluck()
    .all(JSON.stringify(targets)) as string[]
}

/** The blocks `ids`' texts and values link to now. */
function linksIn(db: Database, ids: readonly string[]): string[] {
  if (ids.length === 0) return []
  return db
    .prepare(
      "SELECT l.target FROM block_links l WHERE l.kind = 'id' AND l.source_kind = 'block' AND l.source_id IN (SELECT value FROM json_each(?)) " +
        'UNION ALL SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
        'WHERE v.ref_block_id IS NOT NULL AND bp.block_id IN (SELECT value FROM json_each(?))',
    )
    .pluck()
    .all(JSON.stringify(ids), JSON.stringify(ids)) as string[]
}

/**
 * Passes 5 and 6 over `candidates`: a block a live text links to (code links
 * none, C3, #1307), with no heading, gets a row labelled as its first link
 * reads and a Library entry; one only a value names gets a row alone
 * (`settleUnheadedBlocks`). A row the load made so, that nothing names any
 * more, goes. Returns the rows made, `STUBS_STEP` a step (EA15b part 4b).
 */
function* settleNamedSteps(
  db: Database,
  now: number,
  a: Read,
  candidates: readonly string[],
  scope: ReadScope | undefined,
  names: ReadonlyMap<string, string>,
): Generator<void, string[], void> {
  const made: string[] = []
  const linkers = db.prepare(
    "SELECT l.source_id FROM block_links l JOIN blocks b ON b.id = l.source_id WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block' AND l.source_id NOT IN (SELECT block_id FROM trash) AND (b.kind IS NULL OR b.kind != ?)",
  ).pluck()
  const content = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  const valueLabel = db.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ? ORDER BY rowid LIMIT 1').pluck()
  const exists = db.prepare('SELECT 1 FROM blocks WHERE id = ?').pluck()
  const placedAt = db.prepare('SELECT 1 FROM placements WHERE block_id = ? LIMIT 1').pluck()
  const inTrash = db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck()
  const dropBlock = db.prepare('DELETE FROM blocks WHERE id = ?')
  /** The texts linking a stub to make, which the read leaves out, by file: asked for at once, by heading, so the read grows once (E51). */
  const needed = new Map<string, Set<string>>()
  // The first live text linking each, in the order a load reads the texts:
  // a text in a file the read leaves out, or in the part of one the texts
  // leave out, read too.
  const firstLink = (id: string): { label: string; at: number } | null => {
    let best: { label: string; at: number } | null = null
    const sources = linkers.all(id, CODE_KIND) as string[]
    let asks = 0
    if (scope !== undefined) {
      for (const source of sources) {
        if (a.order.has(source)) continue
        const file = scope.where.headingFile(source)
        if (file === null || (scope.files.has(file) && scope.parts?.has(file) !== true)) continue
        askHeading(needed, file, source)
        asks++
      }
    }
    if (asks > 0) return null
    for (const source of sources) {
      const at = a.order.get(source) ?? Number.MAX_SAFE_INTEGER
      if (best !== null && at >= best.at) continue
      const label = extractInlineLinks((content.get(source) as string | undefined) ?? '').find(([uuid]) => uuid === id)?.[1]
      if (label !== undefined) best = { label, at }
    }
    return best
  }
  /** Whether a live text links `id` with a label. */
  const labelled = (id: string): boolean =>
    (linkers.all(id, CODE_KIND) as string[]).some(source => extractInlineLinks((content.get(source) as string | undefined) ?? '').some(([uuid]) => uuid === id))
  const linked: Array<{ id: string; label: string; at: number }> = []
  const valued: Array<{ id: string; label: string }> = []
  for (const id of new Set(candidates)) {
    if (a.byId.has(id) || a.defs.has(id)) continue
    // A block that has its row takes no label (`makeStub` leaves it): whether
    // a live text links it is all the pass asks, which the index answers and
    // no file's order does (E51).
    const there = exists.get(id) !== undefined
    const link = there ? (labelled(id) ? { label: '', at: 0 } : null) : firstLink(id)
    const value = valueLabel.get(id) as string | undefined
    if (link !== null) linked.push({ id, ...link })
    // A label stored empty follows its node (E22): the node dropped with its
    // holder keeps the name it had (F7).
    else if (value !== undefined) valued.push({ id, label: value !== '' ? value : (names.get(id) ?? value) })
    else if (exists.get(id) !== undefined && placedAt.get(id) === undefined && inTrash.get(id) === undefined) dropBlock.run(id)
  }
  if (needed.size > 0) throw new NeedFiles([], needed)
  // Linked first, by where a load meets the link, as the pass makes them.
  linked.sort((x, y) => x.at - y.at)
  let asked = 0
  for (const { id, label } of linked) {
    if (makeStub(db, id, label, !a.trashed.has(id), now)) made.push(id)
    if (++asked % STUBS_STEP === 0) yield
  }
  for (const { id, label } of valued) {
    makeStub(db, id, label, false, now)
    if (++asked % STUBS_STEP === 0) yield
  }
  return made
}

// ---------------------------------------------------------------------------
// By file (EA12a)
// ---------------------------------------------------------------------------

/** The files a reload by file read, joined: as the index holds them, and as they load. */
interface FilesTexts {
  before: string
  after: string
  /** Headings changed on both sides, when `after` merges an edit Aleph holds unsaved. */
  conflicts: number
  /** The files read in part, and each heading kept with children left out, with its file (EA15b part 4). */
  parts?: ReadonlySet<string>
  ajar?: ReadonlyMap<string, string>
  /** Each heading whose list is read by its window, with its file (EA15b part 4c). */
  windowed?: ReadonlyMap<string, string>
}

/** What a reload by file reads from: the session's files, its copies and its trash. */
export interface FilesReload {
  /** The files changed outside Aleph since it last wrote them, by path: what was found of each, null for one gone. The paths alone are read here. */
  changed: ReadonlyMap<string, unknown>
  /** Every file of the folder, recorded or found: reading them all is EA11's whole reload. */
  all: ReadonlySet<string>
  /**
   * The files at `paths`, joined, as the index holds them and as they load:
   * those of `whole` in full, the others in part where they can be, each
   * file of `keep` cut down to what differs and the headings `keep` names
   * (EA15b part 4c), the headings `open` names with their rows (part 4d).
   */
  texts(paths: ReadonlySet<string>, whole: ReadonlySet<string>, keep: Headings, open: Headings): FilesTexts
  /** The trash file's text as the index holds it, and as it loads. */
  trash: { before: string; after: string }
}

/** The files never read in part: the definitions and the tags' bindings are read from their whole lists. */
export const NEVER_IN_PART: ReadonlySet<string> = new Set(['tags.org', 'properties.org'])

/** The node a part of the file at `path` is read under: the one its top names, or the Library for a month of its pages. */
const partNode = (path: string, part: PartRead): string | null => part.top ?? (path.startsWith(`${LIBRARY_DIR}/`) ? LIBRARY_BLOCK_ID : null)

/**
 * Whether `part` stands for the two texts of the file at `path` in a read:
 * one whose top is left out, or read by its window, in a file that names no
 * node, is read whole.
 */
export function partStands(path: string, part: PartRead): boolean {
  return !NEVER_IN_PART.has(path) && !((part.topAjar || part.topWindowed) && partNode(path, part) === null)
}

/**
 * The files at `paths` as the index holds them (`base`) and as they load
 * (`theirs`), each changed one outside `whole` cut down to what differs
 * (`readInPart`, EA15b part 4), a list that changed at one end read by its
 * window (part 4c), for `FilesReload.texts`. A Library month's top is the
 * Library. A file whose top is left out, or read by its window, and names
 * no node is read whole. `made` holds the parts the jobs process cut already
 * (`found-job.ts`): each stands for its file's two texts, which `base` and
 * `theirs` then leave out, and is one `partStands` passed.
 *
 * A file of `keep` outside `whole` is cut with the headings `keep` names
 * kept, and the ones above them, whether or not it changed (part 4c): its
 * two texts are in `base` and `theirs`, and a part `made` holds of it is
 * left unused, since the jobs process cut it without them. An unchanged
 * Library month so cut puts no Library into `ajar`: the Library's list
 * spans files, a month the read leaves out holds pages of it as this one
 * does, and the list is written between neighbours with the refile behind
 * it.
 *
 * The headings `open` names in a file of `keep` come with their rows, each
 * by its own lines (part 4d). A Library month so cut keeps its window as it
 * was when a heading is kept in the run the window leaves out (`topSpans`):
 * the Library's list is written between two neighbours whatever lies
 * between them. Once a Library month of the read reads its top list as
 * changed, the Library leaves `ajar`, whatever the other months hold of it:
 * its list is then written between neighbours.
 */
export function textsInPart(
  base: ReadonlyMap<string, string>,
  theirs: ReadonlyMap<string, string>,
  whole: ReadonlySet<string>,
  made: ReadonlyMap<string, PartRead> = new Map(),
  keep: Headings = new Map(),
  open: Headings = new Map(),
): {
  before: Map<string, string>
  after: Map<string, string>
  parts: Set<string>
  ajar: Map<string, string>
  windowed: Map<string, string>
  headings: number
  kept: number
} {
  const before = new Map(base)
  const after = new Map(theirs)
  const parts = new Set<string>()
  const ajar = new Map<string, string>()
  const windowed = new Map<string, string>()
  let headings = 0
  let kept = 0
  /** A Library month's part reads the Library's list as changed: its pages there in full, or by their window. */
  let libraryRead = false
  const take = (path: string, part: PartRead, top = true) => {
    if (path.startsWith(`${LIBRARY_DIR}/`) && !part.topAjar && part.headings.before + part.headings.after > 0 && part.before !== part.after) libraryRead = true
    before.set(path, part.before)
    after.set(path, part.after)
    parts.add(path)
    for (const id of part.ajar) ajar.set(id, path)
    const node = partNode(path, part)
    if (node !== null && part.topAjar && top) ajar.set(node, path)
    for (const id of part.windowed) windowed.set(id, path)
    if (node !== null && part.topWindowed) windowed.set(node, path)
    headings += part.headings.after
    kept += part.kept.after
  }
  for (const [path, was] of base) {
    const is = theirs.get(path)
    if (is === undefined || whole.has(path) || NEVER_IN_PART.has(path)) continue
    const ids = keep.get(path)
    if (ids === undefined && (is === was || made.has(path))) continue
    const rows = open.get(path)
    const part = readInPart(was, is, ids === undefined ? { window: true } : { window: true, keep: ids, topSpans: path.startsWith(`${LIBRARY_DIR}/`), ...(rows === undefined ? {} : { open: rows }) })
    // An unchanged Library month read for a few of its pages puts no Library into `ajar` (decision 7).
    if (partStands(path, part)) take(path, part, !(is === was && path.startsWith(`${LIBRARY_DIR}/`)))
  }
  for (const [path, part] of made) if (!keep.has(path)) take(path, part)
  // The Library's list read as changed in one month is written between
  // neighbours, whatever the other months hold of it: it is not ajar for a
  // month whose pages read alike (part 4d).
  if (libraryRead) ajar.delete(LIBRARY_BLOCK_ID)
  return { before, after, parts, ajar, windowed, headings, kept }
}

/** How many times a reload reads more files before it reads them all. */
const MOST_READS = 6

/** What a reload by file read: the headings changed on both sides of a merge, the files read, those read in full, and the reads it took. */
interface FilesRead {
  conflicts: number
  read: number
  whole: number
  tries: number
}

/** A reload by file's result, with what it read. */
export type FilesReloaded = Reloaded & FilesRead

/** One try's writes, still to make, with what the try read. */
export type FilesPlan = ReloadPlan & FilesRead

/** What became of a try's plan: its result, or the files it found it needs. */
type Outcome = Reloaded | NeedFiles

/**
 * A place a reload by file may end its task and go on in the next (EA15b
 * part 4b, step 7): `try`, a try asked for more files, and the next one
 * reads them; `plan`, a try read texts of `PLAN_TURN_CHARS` or more, and
 * its comparison follows, or a try's Trash asked by heading alone, and the
 * comparison run beside its asks follows (part 4d); `part`, a piece of a
 * comparison ended (the plan in pieces, step 7b).
 */
export interface Turn {
  turn: 'try' | 'plan' | 'part'
}

/** The characters of a try's two texts from which its read and its comparison are tasks apart. */
const PLAN_TURN_CHARS = 1 << 20

/**
 * The tries of a reload by file, one loop for a reload in one go and one in
 * turns: each try reads its files, compares, and yields its plan for the
 * caller to run, which sends back what became of it. A try that needs more
 * files, before its plan or from it, is followed by one that reads them: a
 * file asked for whole in full, one asked for by heading cut down to the
 * headings asked of it so far (EA15b part 4c), those asked for with their
 * rows among them (`opened`, part 4d). A try whose Trash asks by
 * heading alone runs its comparison too, for what it asks, and sets its
 * plan aside (`trashRead`). Between the two, and between
 * a long read and its comparison, it yields a `Turn`, which its caller
 * passes over or ends its task at; a turn is answered with nothing. Returns
 * the reload's result.
 */
function* readTries(db: Database, reload: FilesReload, opts: Omit<ReloadOptions, 'scope'>): Generator<FilesPlan | Turn, FilesReloaded, Outcome | undefined> {
  let read = withNodes(reload.changed.keys(), reload.all)
  /** The files a read asked for whole: each is read whole from then on. */
  const asked = new Set<string>()
  /** The headings the reads asked for, by file: each file is read in part with them kept, until it is asked for whole. */
  const wanted = new Map<string, Set<string>>()
  /** The headings of `wanted` asked for with their rows. */
  const opened = new Map<string, Set<string>>()
  const ask = (need: string[] | 'all', headings: Headings, open: Headings = new Map()) => {
    for (const path of need === 'all' ? reload.changed.keys() : need) asked.add(path)
    if (need === 'all') wanted.clear()
    else {
      for (const [path, ids] of headings) {
        if (asked.has(path)) continue
        const has = wanted.get(path)
        const rows = open.get(path) ?? new Set<string>()
        const hasRows = opened.get(path)
        // Asked again for headings its part was cut to keep: the cut can't
        // show them (a text that holds no such heading), so the file is
        // read whole, and every ask reads something more.
        if (has !== undefined && [...ids].every(id => has.has(id)) && [...rows].every(id => hasRows?.has(id) === true)) asked.add(path)
        else {
          wanted.set(path, new Set([...(has ?? []), ...ids]))
          if (rows.size > 0) opened.set(path, new Set([...(hasRows ?? []), ...rows]))
        }
      }
    }
    for (const path of asked) {
      wanted.delete(path)
      opened.delete(path)
    }
    if (need === 'all') opened.clear()
    read = need === 'all' ? new Set(reload.all) : withNodes([...read, ...need, ...headings.keys()], reload.all)
  }
  for (let tries = 0; ; tries++) {
    // Everything, as one text with no scope: once every file is read,
    // every changed one was asked for whole, and none is read by the
    // headings asked of it.
    const whole =
      tries >= MOST_READS ||
      (wanted.size === 0 && [...reload.all].every(path => read.has(path)) && [...reload.changed.keys()].every(path => asked.has(path)))
    if (whole) read = new Set([...reload.all, ...read])
    const texts = reload.texts(read, whole ? read : asked, wanted, opened)
    // Long texts: the files' read was a task, and the Trash's read with the comparison is the next.
    if (texts.before.length + texts.after.length >= PLAN_TURN_CHARS) yield { turn: 'plan' }
    const took: FilesRead = {
      conflicts: texts.conflicts,
      read: read.size,
      whole: whole ? read.size : read.size - (texts.parts?.size ?? 0),
      tries: tries + 1,
    }
    let trash = reload.trash
    let scope: ReadScope | undefined
    if (!whole) {
      const where = new IndexFiles(db)
      const kept = trashRead(read, texts, reload.trash, where, opened)
      trash = kept
      scope = {
        files: read,
        where,
        ...(texts.parts === undefined ? {} : { parts: texts.parts }),
        ...(texts.ajar === undefined ? {} : { ajar: texts.ajar }),
        ...(texts.windowed === undefined ? {} : { windowed: texts.windowed }),
      }
      if (kept.need !== null || kept.headings.size > 0) {
        const headings = new Map([...kept.headings].map(([path, ids]) => [path, new Set(ids)]))
        // The Trash asks by heading alone: the comparison runs beside it,
        // on the entries that touch what the texts hold and ask for
        // nothing, and the headings it asks for are read in the same try
        // (part 4c, step 4). A plan it returns is set aside, and so is an
        // ask for a file whole or for every file, which texts without the
        // rows the Trash asked for can make where the next try's won't:
        // the next try finds any of them again if it still holds.
        if (kept.need === null) {
          // A task of its own: the files' read and the Trash's were this one's (part 4d).
          yield { turn: 'plan' }
          try {
            yield* asTurns(planReloadSteps(db, { text: texts.before, trash: trash.before }, { text: texts.after, trash: trash.after }, { ...opts, scope }))
          } catch (err) {
            if (!(err instanceof NeedFiles)) throw err
            for (const [path, ids] of err.headings) for (const id of ids) askHeading(headings, path, id)
          }
        }
        ask(kept.need ?? [], headings, kept.open)
        yield { turn: 'try' }
        continue
      }
    }
    let planned: Reloaded | ReloadPlan | NeedFiles
    try {
      planned = yield* asTurns(
        planReloadSteps(db, { text: texts.before, trash: trash.before }, { text: texts.after, trash: trash.after }, scope === undefined ? opts : { ...opts, scope }),
      )
    } catch (err) {
      if (!(err instanceof NeedFiles)) throw err
      planned = err
    }
    let outcome: Outcome
    if (planned instanceof NeedFiles || !('steps' in planned)) outcome = planned
    else {
      const answer = yield { ...planned, ...took }
      if (answer === undefined) throw new Error('a reload by file: a plan was passed over as a turn is')
      outcome = answer
    }
    if (outcome instanceof NeedFiles) {
      // With every file read there is no more to ask for: the caller rebuilds.
      if (whole) return { ok: false, reason: `the files read leave out ${outcome.message}`, need: outcome.need, ...took }
      ask(outcome.need, outcome.headings)
      yield { turn: 'try' }
      continue
    }
    return { ...outcome, ...took }
  }
}

/** A comparison's pieces as the turns of a reload by file: each piece's end is a `part`. */
function* asTurns<T>(steps: Generator<void, T, void>): Generator<Turn, T, Outcome | undefined> {
  let at = steps.next()
  while (at.done !== true) {
    yield { turn: 'part' }
    at = steps.next()
  }
  return at.value
}

/** A plan run by `run`: its result, or the files it threw for, the transaction rolled back. */
function outcomeOf(run: () => Reloaded): Outcome {
  try {
    return run()
  } catch (err) {
    if (err instanceof NeedFiles) return err
    throw err
  }
}

/**
 * The tries `reloadByFiles` stopped at, by the reload it was given, with
 * the plan or the turn they stand at: `reloadByFilesLong` goes on from
 * there, where it would read and compare the same files again.
 */
const paused = new WeakMap<FilesReload, { tries: ReturnType<typeof readTries>; at: IteratorResult<FilesPlan | Turn, FilesReloaded> }>()

/**
 * Bring the index to the folder `reload` finds (EA12a): the changed files
 * are read, in part (EA15b part 4), with the files of the nodes above them;
 * the comparison asks for any other it needs, and for a file read in part
 * that it needs whole, and after a few asks every file is read. `whole` is
 * how many of the files read were read in full, `tries` how many reads it
 * took.
 *
 * With `long`, the reload writes nothing once it would go in turns (EA15b
 * part 4b, decision 18): a try asked for more files, a try's texts pass
 * `PLAN_TURN_CHARS`, or a try would write `long` headings or more. The
 * answer is then `{ ok: false, reason: 'long', long }`, the plan's size or
 * 0 at a turn, and `reloadByFilesLong`, given the same `reload`, goes on
 * from there. Without `long` every turn is passed over: one go, one task.
 */
export function reloadByFiles(db: Database, reload: FilesReload, opts: Omit<ReloadOptions, 'scope'> & { long?: number } = {}): FilesReloaded {
  const { long, ...rest } = opts
  const tries = readTries(db, reload, rest)
  let at = tries.next()
  while (at.done !== true) {
    const value = at.value
    if ('turn' in value) {
      if (long !== undefined && value.turn !== 'part') {
        paused.set(reload, { tries, at })
        return { ok: false, reason: 'long', long: 0, conflicts: 0, read: 0, whole: 0, tries: 0 }
      }
      at = tries.next(undefined)
      continue
    }
    if (long !== undefined && value.size >= long) {
      paused.set(reload, { tries, at })
      return { ok: false, reason: 'long', long: value.size, conflicts: value.conflicts, read: value.read, whole: value.whole, tries: value.tries }
    }
    at = tries.next(outcomeOf(() => runPlan(db, value)))
  }
  return at.value
}

/**
 * `reloadByFiles` for a reload in turns (EA15b part 4b, step 7): the same
 * loop, gone on with from where `reloadByFiles` stopped for the same
 * `reload`, or started from the first try. At a turn it waits for `pause`,
 * which takes the turn it stands at and ends the task, and goes on in the
 * next: each try is a task of its own. A plan of `opts.long` headings or
 * more is handed to `run`, which
 * runs its steps in a transaction of its own, the foreign keys off, as slow
 * as it likes (the session's write line, a slice a tick), and answers with
 * what the steps returned; a `run` that rejects with a file a step needed
 * has rolled back, and the next try reads that file. A shorter plan runs in
 * one go, in the task it was made in. Nothing else may write the index
 * between two turns: the caller holds the line (`WriteLine.reserve`).
 */
export async function reloadByFilesLong(
  db: Database,
  reload: FilesReload,
  opts: Omit<ReloadOptions, 'scope'> & { long: number },
  run: (plan: FilesPlan) => Promise<Reloaded>,
  pause: (turn: Turn) => Promise<void>,
): Promise<FilesReloaded> {
  const { long, ...rest } = opts
  const from = paused.get(reload)
  paused.delete(reload)
  const tries = from?.tries ?? readTries(db, reload, rest)
  let at = from?.at ?? tries.next()
  while (at.done !== true) {
    const value = at.value
    if ('turn' in value) {
      await pause(value)
      at = tries.next(undefined)
      continue
    }
    if (value.size < long) {
      at = tries.next(outcomeOf(() => runPlan(db, value)))
      continue
    }
    let outcome: Outcome
    try {
      outcome = await run(value)
    } catch (err) {
      if (!(err instanceof NeedFiles)) throw err
      outcome = err
    }
    at = tries.next(outcome)
  }
  return at.value
}

/**
 * `paths` with the files of the nodes above them: a load reads a month's
 * year and the Calendar, a page's Library, from theirs. A year with no file
 * of its own (EA12c) is made by the join from a month of it, so asking for
 * the year reads its first month, of the folder's files `all`.
 */
function withNodes(paths: Iterable<string>, all: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  // A node's file the folder doesn't hold says nothing, which the join makes.
  const node = (path: string) => {
    if (all.has(path)) out.add(path)
  }
  for (const path of paths) {
    out.add(path)
    if (path.startsWith(`${LIBRARY_DIR}/`)) node(present(ANCHOR_FILE.get(LIBRARY_BLOCK_ID)))
    if (path.startsWith(`${CALENDAR_DIR}/`)) node(present(ANCHOR_FILE.get(DAYS_BLOCK_ID)))
    const month = /^calendar\/(\d{4})-\d{2}\.org$/u.exec(path)
    if (month !== null) node(yearFile(Number(month[1])))
    const year = /^calendar\/(\d{4})\.org$/u.exec(path)
    if (year !== null && !all.has(path)) {
      const first = [...all].filter(p => p.startsWith(`${CALENDAR_DIR}/${year[1]}-`)).sort()[0]
      if (first !== undefined) out.add(first)
    }
  }
  return out
}

const DRAWER_ID = /^:ID:\s+(\S+)\s*$/gmu
const TRASHED_FROM = /^:TRASHED_FROM\+?:\s*(.*)$/gmu

/** The ids of the headings in `text`. */
function idsIn(text: string): string[] {
  return [...text.matchAll(DRAWER_ID)].map(m => present(m[1]))
}

/** A trash file's text cut into its entries, each a top-level heading with its rows, after the lines before them. */
function trashEntries(text: string): { head: string; entries: Array<{ key: string; text: string }> } {
  const at = text.search(/^\* /mu)
  if (at === -1) return { head: text, entries: [] }
  const entries = text
    .slice(at)
    .split(/^(?=\* )/mu)
    .map(entry => ({ key: idsIn(entry)[0] ?? entry, text: entry }))
  return { head: text.slice(0, at), entries }
}

/**
 * The trash entries a reload by file reads (EA4's graft): those with a place
 * or a heading in the files read. One with places in files the read leaves
 * out needs them read; one changed with no place left anywhere goes to the
 * Library as an orphan, beyond the read, which then reads everything. The
 * others are the index's.
 *
 * What an entry names that the texts don't hold is asked by heading
 * (`headings`, EA15b part 4c): its file is cut down to the row and the ones
 * above it. A place's parent is asked for with its rows (`open`, part 4d),
 * since the graft reads the whole list the entry stood in: a parent the
 * texts leave out, one held with children left out, and one whose list is
 * read by its window. The Library, whose rows are every month's pages, and
 * a parent asked so already (`wantedRows`) and still held that way, ask for
 * that file whole (`need`). An entry that reads alike in both trash files
 * asks nothing for its place under the Library held with pages left out: it
 * stands alike in both texts, and the Library's list is not written for it.
 *
 * The asks are worked out to their end (part 4c, step 4): what a pass asks
 * for by heading counts as held in the next, where an entry that touched
 * nothing may touch a row asked for and name more, until a pass asks for
 * nothing new. No text is read for it. With asks, `before` and `after` are
 * the entries that touch what the texts do hold and ask for nothing, for a
 * comparison run beside the asks. An entry that asks is left out of it: the
 * graft would set it last under its parent, the row it goes after not being
 * there yet, and the list would read as changed where it isn't.
 */
function trashRead(
  read: ReadonlySet<string>,
  texts: FilesTexts,
  trash: { before: string; after: string },
  where: IndexFiles,
  wantedRows: Headings = new Map(),
): { before: string; after: string; need: string[] | 'all' | null; headings: Headings; open: Headings } {
  const held = new Set([...idsIn(texts.before), ...idsIn(texts.after)])
  const before = trashEntries(trash.before)
  const after = trashEntries(trash.after)
  const was = new Map(before.entries.map(e => [e.key, e.text]))
  const is = new Map(after.entries.map(e => [e.key, e.text]))
  const parts = texts.parts ?? new Set<string>()
  const ajar = texts.ajar ?? new Map<string, string>()
  // The file of a list read by its window that an entry is placed in: the
  // graft sets an entry after the row its place names, or last where the
  // texts hold no such row, and a window can leave that row out, or the
  // rows the entry goes after. The Library is the exception: its pages
  // stand in the order they were made, whatever place the graft gives one.
  const windowed = (parent: string): string | null => (parent === LIBRARY_BLOCK_ID ? null : (texts.windowed?.get(parent) ?? null))
  // The file of an id the texts don't hold: one the read leaves out, or one
  // read in part, which leaves the id's heading out (EA15b part 4).
  const outside = (id: string): string | null => {
    if (held.has(id)) return null
    const file = where.headingFile(id)
    return file !== null && (!read.has(file) || parts.has(file)) ? file : null
  }
  const need = new Set<string>()
  const headings = new Map<string, Set<string>>()
  /** The headings asked for with their rows: a place's parent, whose list the graft reads in full. */
  const open = new Map<string, Set<string>>()
  const relevant = new Set<string>()
  /** The ids asked for by heading so far: held, to the next pass. */
  const asked = new Set<string>()
  /** The entries that ask for something. */
  const asking = new Set<string>()
  const entries = [...before.entries, ...after.entries].map(entry => {
    // Each place's parent, and the row it goes after there, which the graft finds in the files.
    const from = [...entry.text.matchAll(TRASHED_FROM)].map(m => parseTrashPlace(present(m[1]))).filter((p): p is NonNullable<typeof p> => p !== null)
    return { key: entry.key, from, ids: idsIn(entry.text), changed: was.get(entry.key) !== is.get(entry.key) }
  })
  for (;;) {
    const had = asked.size + need.size
    for (const entry of entries) {
      const { from, ids } = entry
      const places = from.flatMap(p => (p.afterId === null ? [p.parentId] : [p.parentId, p.afterId]))
      // A place under a heading the texts hold with children left out reads
      // alike in both: it touches nothing they hold (EA15b part 4).
      const touching = (has: (id: string) => boolean) =>
        ids.some(has) || from.some(p => !ajar.has(p.parentId) && (has(p.parentId) || (p.afterId !== null && has(p.afterId))))
      if (touching(id => held.has(id))) relevant.add(entry.key)
      const touches = relevant.has(entry.key) || touching(id => asked.has(id))
      if (!touches && !entry.changed) continue
      // What it names is in the texts, or is asked for by its heading; each
      // list it is placed in is there in full, or its file is read whole.
      let asks = 0
      for (const id of [...places, ...ids]) {
        const file = outside(id)
        if (file === null) continue
        askHeading(headings, file, id)
        asks++
      }
      for (const p of from) {
        // A place's parent the texts leave out is asked for with its rows:
        // the graft reads the list the entry stood in.
        const out = outside(p.parentId)
        if (out !== null) {
          askHeading(open, out, p.parentId)
          continue
        }
        // The Library held with pages left out, and an entry that reads
        // alike in both trash files: it stands alike in both texts, and the
        // Library's list is not written for it.
        if (p.parentId === LIBRARY_BLOCK_ID && !entry.changed) continue
        const file = ajar.get(p.parentId) ?? windowed(p.parentId)
        if (file === null) continue
        // A parent held with rows left out, or by its window, is asked for
        // with its rows, by its heading. The Library, whose rows are every
        // month's pages, and a parent asked so already, bring the file whole.
        if (p.parentId !== LIBRARY_BLOCK_ID && wantedRows.get(file)?.has(p.parentId) !== true) {
          askHeading(headings, file, p.parentId)
          askHeading(open, file, p.parentId)
        } else need.add(file)
        asks++
      }
      if (!touches && asks === 0) return { before: '', after: '', need: 'all', headings: new Map(), open: new Map() }
      if (asks > 0) asking.add(entry.key)
    }
    for (const ids of headings.values()) for (const id of ids) asked.add(id)
    if (asked.size + need.size === had) break
  }
  const keep = (t: { head: string; entries: Array<{ key: string; text: string }> }) => t.head + t.entries.filter(e => relevant.has(e.key) && !asking.has(e.key)).map(e => e.text).join('')
  return { before: keep(before), after: keep(after), need: need.size > 0 ? [...need] : null, headings, open }
}

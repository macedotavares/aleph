// The lists a formula reads from the graph (FX6,
// docs/plans/fx6-nodes-and-lists.md D13, D14, D18, D19): the nodes that link
// to a node or name it in a property, the nodes it links to, the nodes it is
// placed under, every node under it and every node above it. Each is a kept
// list of the formulas' keeper (`formula-lists.ts`), under its source's key
// (`formulaSourceKey`), as columns by its nodes' `blocks.rowid`, as a tag's
// carriers are kept (`formula-tag-lists.ts`).
//
// What each lists, every node once and out of the Trash:
// - `refs:<x>`: the nodes References lists for x under "Mentioned in", under
//   "Appears as" and under a property's named section, in the index's block
//   order; built from References' own conditions (`mentionsSql`,
//   `HOLDER_VALUES_SQL`, `holderOtherValuesSql`). The Date values a Calendar
//   day falls in are left out: no change set names the day for them.
// - `refs:<x> <def>`: the holders among them of the property `def`.
// - `links:<x>`: the nodes x's text links to, the nodes its properties name
//   (each with a row of its own) and the nodes its values' own blocks
//   mention, in block order.
// - `places:<x>`: the parent of each of its rows, the Library, Favorites and
//   Root left out, and the holder of each value naming it, oldest place first.
// - `descendants:<x>`: every node under x in the outline's order, each at its
//   first meeting, by the rows a node's list reads, 100 levels at most.
// - `ancestors:<x>`: every node above x, nearest first, each step its first
//   place, as ANCESTOR walks (`readAncestor`).
//
// The reads go through SQL alone, so the search thread runs them too. A list
// a change set touches is read again whole (D19, `graphListChange`): no row
// is placed alone. Two things a change set names by the node alone, and by
// no node of the list:
// - a row of a list that goes to the Trash: the read that sets the cells of
//   the rows a change set names finds it, and the list is read again
//   (`formula-lists.ts`);
// - a node that would be in `refs:` or `links:` were it placed or out of the
//   Trash (a holder with no row yet, a linked node in the Trash, a value's
//   node with no row of its own): the read gives these beside the columns,
//   and the list keeps them (`KeptList.waits`).

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, formulaSourceOf, type FormulaSource } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { notCode } from './code-blocks.js'
import { ColumnsBuilder, rowHash, type KeptList, type ListColumns, type RowHash } from './formula-columns.js'
import { ANCESTOR_LEVELS, listLength, liveCell, nodeKind, readAncestor } from './formula-world.js'
import { READ_FIELD, VALUE_BLOCKS_MENTIONING_SQL } from './node-places.js'
import { LISTED_MENTION_SQL } from './references.js'
import { UNDER_SHARED_SQL, leftOutOfReferences } from './shared-placed.js'

/** A node of a list as its read gives it: its block, its block's rowid, its text and kind; a read's own columns after, taken as they come. */
type Row = readonly [id: string, rowid: number, content: string, kind: string | null, ...read: unknown[]]

/** A node as `refs:` and `links:` read it, once for each way it is reached: with whether that way puts it in the list now (null: no way, `referring`). */
type Reached = [id: string, rowid: number, content: string, kind: string | null, taken: number | null]

/** A node under another as a level of `descendants:` reads it, with the node it is under and whether a row stands under it (1). */
type Under = [id: string, rowid: number, content: string, kind: string | null, parent: string, held: number]

const columns = (b: string): string => `${b}.id, ${b}.rowid, ${b}.content, ${b}.kind`
const live = (b: string): string => `${b}.id NOT IN (SELECT block_id FROM trash)`

/** How the walk of a node's links marks a linking block with no row: neither in the list (1) nor waiting (0). */
const VALUE_BLOCK = -1

/**
 * The blocks whose text links to the node bound, out of the Trash, the node
 * itself left out, in one walk of its links: each with 1 when "Mentioned in"
 * lists it (`mentionsSql`, `references.ts`: no code block, with a place a
 * mentions list shows), `VALUE_BLOCK` when it has no row at all, so it may
 * be a value's own block (`VALUE_BLOCKS_MENTIONING_SQL`), and null otherwise.
 * A change set names the node bound when any of that changes. Binds the node
 * twice.
 */
const LINKING =
  `SELECT ${columns('b')}, CASE WHEN ${notCode('b')} AND EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id AND ${LISTED_MENTION_SQL}) THEN 1 ` +
  `WHEN NOT EXISTS (SELECT 1 FROM placements pw WHERE pw.block_id = b.id) THEN ${String(VALUE_BLOCK)} END ` +
  "FROM block_links l CROSS JOIN blocks b ON b.id = l.source_id WHERE l.target = ? AND l.kind = 'id' AND l.source_kind = 'block' AND b.id != ? " +
  `AND ${live('b')}`

/** A value's holder out of the Trash, its field read, with whether it has a row somewhere: References lists the ones that do (`LISTED_HOLDER`). */
const HOLDER = `SELECT ${columns('b')}, EXISTS (SELECT 1 FROM placements WHERE block_id = b.id) FROM`
const HELD = `CROSS JOIN block_properties bp ON bp.id = v.property_id CROSS JOIN blocks b ON b.id = bp.block_id WHERE ${READ_FIELD} AND ${live('b')}`

/**
 * The holders of the node bound: of a value naming it (`HOLDER_VALUES_SQL`),
 * and of a value whose own block mentions it (`holderOtherValuesSql`);
 * `only` a condition more on the field. Binds the node, `only`'s, the node
 * twice, then `only`'s again.
 */
const holding = (only: string): string =>
  `${HOLDER} block_property_values v ${HELD} AND v.ref_block_id = ?${only} ` +
  `UNION ALL ${HOLDER} (SELECT id FROM block_property_values WHERE ref_block_id IN (${VALUE_BLOCKS_MENTIONING_SQL})) held ` +
  `CROSS JOIN block_property_values v ON v.id = held.id ${HELD}${only}`

/**
 * The last arm of `refs:`: one row, sorted first by its block order of -1,
 * where something stands under the Shared node, so that rows of a node someone
 * else shared may have to be left out, as References leaves them out.
 */
const UNDER_SHARED = `UNION ALL SELECT '', -1, '', NULL, 0 WHERE ${UNDER_SHARED_SQL}`

/** The holders of a value naming the node bound (`HOLDER_VALUES_SQL`). Binds the node. */
const NAMING = `${HOLDER} block_property_values v ${HELD} AND v.ref_block_id = ?`
/** The holders of a value whose own block is among the blocks bound as a JSON list (`holderOtherValuesSql`). */
const HOLDING_BLOCKS = `${HOLDER} block_property_values v ${HELD} AND v.ref_block_id IN (SELECT value FROM json_each(?))`

const REFS = `${LINKING} UNION ALL ${NAMING} ${UNDER_SHARED} ORDER BY 2`
const REFS_BY_FIELD = `${holding(' AND bp.property_id = ?')} ${UNDER_SHARED} ORDER BY 2`

/** A node's values, each with its field read. */
const VALUES_OF = `FROM block_properties bp CROSS JOIN block_property_values v ON v.property_id = bp.id`
const OWN_ROW = 'EXISTS (SELECT 1 FROM placements p WHERE p.block_id = v.ref_block_id)'

/**
 * The nodes the node bound links to, each with whether the list takes it:
 * its text's links, none from a code block's; the nodes its values name, each
 * taken with a row of its own (a value with none lives in its field); and
 * the nodes those values' blocks mention. One in the Trash is not taken.
 * Binds the node six times.
 */
const LINKS =
  `SELECT ${columns('n')}, ${live('n')} FROM block_links l CROSS JOIN blocks b ON b.id = l.source_id CROSS JOIN blocks n ON n.id = l.target ` +
  `WHERE l.source_kind = 'block' AND l.source_id = ? AND l.kind = 'id' AND ${notCode('b')} AND n.id != ? ` +
  `UNION ALL SELECT ${columns('n')}, ${live('n')} AND ${OWN_ROW} ${VALUES_OF} CROSS JOIN blocks n ON n.id = v.ref_block_id ` +
  `WHERE bp.block_id = ? AND ${READ_FIELD} AND n.id != ? ` +
  `UNION ALL SELECT ${columns('n')}, ${live('n')} ${VALUES_OF} ` +
  "CROSS JOIN block_links w ON w.source_kind = 'block' AND w.source_id = v.ref_block_id AND w.kind = 'id' CROSS JOIN blocks n ON n.id = w.target " +
  `WHERE bp.block_id = ? AND ${READ_FIELD} AND NOT ${OWN_ROW} AND n.id != ? ORDER BY 2`

/** The rows `refs:` and `links:` read, in block order, parted: each node once, in the list when one way it is reached takes it, and waiting when none does. */
function parted(reached: readonly Reached[]): { rows: Row[]; waits: string[] } {
  const rows: Row[] = []
  const waits: string[] = []
  // Each node's ways lie together, in block order: its first way stands for it, the read's own array, with no copy.
  let last: Reached | null = null
  let taken = false
  const settle = (): void => {
    if (last === null) return
    if (taken) rows.push(last)
    else waits.push(last[0])
  }
  for (const way of reached) {
    if (last !== null && last[1] === way[1]) {
      taken ||= way[4] === 1
      continue
    }
    settle()
    last = way
    taken = way[4] === 1
  }
  settle()
  return { rows, waits }
}

const NODE = 'SELECT n.id, n.rowid, n.content, n.kind FROM blocks n'

/**
 * The places of the node bound, oldest first: the parent of each of its rows,
 * and the holder of each value naming it (`FIELD_HOLDERS_SQL`,
 * `node-places.ts`). Binds the node, the three parents left out, the node.
 */
const PLACES =
  'SELECT n.id, n.rowid, n.content, n.kind FROM (' +
  'SELECT p.parent_id AS id, p.created_at AS at, 0 AS field, p.rowid AS seq FROM placements p WHERE p.block_id = ? AND p.parent_id NOT IN (?, ?, ?) ' +
  'UNION ALL SELECT bp.block_id, v.created_at, 1, v.rowid FROM block_property_values v CROSS JOIN block_properties bp ON bp.id = v.property_id ' +
  `WHERE v.ref_block_id = ?) place CROSS JOIN blocks n ON n.id = place.id WHERE ${live('n')} ORDER BY place.at, place.field, place.seq`

/**
 * The rows of the nodes bound as a JSON list, by `readListColumns`' rule, each
 * with its parent and whether any row stands under it, so the next level asks
 * nothing of a leaf; up to the limit bound, none with -1.
 */
const UNDER =
  'SELECT b.id, b.rowid, b.content, b.kind, p.parent_id, EXISTS (SELECT 1 FROM placements c WHERE c.parent_id = b.id) ' +
  'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
  'WHERE p.parent_id IN (SELECT value FROM json_each(?)) AND p.block_id NOT IN (SELECT block_id FROM trash) ' +
  'ORDER BY p.parent_id, p.position, p.rowid LIMIT ?'

/** How many links, values and rows name `@x`, each counted up to `@cap`: about what a list of them holds at most, with no row of it read. */
const REACH =
  "SELECT (SELECT COUNT(*) FROM (SELECT 1 FROM block_links WHERE target = @x AND kind = 'id' AND source_kind = 'block' LIMIT @cap)), " +
  '(SELECT COUNT(*) FROM (SELECT 1 FROM block_property_values WHERE ref_block_id = @x LIMIT @cap)), ' +
  '(SELECT COUNT(*) FROM (SELECT 1 FROM placements WHERE block_id = @x LIMIT @cap))'

/**
 * Whether a list may hold more than `rows` rows, asked before it is read: by
 * counts of what names its node that stop there, or its node's own rows. A
 * node's links and the nodes above it are few: its text's, 100 levels.
 */
function mayPass(db: Database, source: FormulaSource, rows: number): boolean {
  if (source.kind === 'links' || source.kind === 'ancestors') return false
  if (source.kind === 'descendants') return listLength(db, source.of) > rows
  const [links, values, places] = statement(db, REACH, { raw: true }).get({ x: source.of, cap: rows + 1 }) as [number, number, number]
  return (source.kind === 'refs' ? links + values : places + values) > rows
}

/** Each node once, at its first row. */
function once(rows: readonly Row[]): Row[] {
  const seen = new Set<string>()
  return rows.filter(([id]) => !seen.has(id) && seen.add(id))
}

/**
 * The rows of every node under `top`, by the node they are under: a level's
 * in one statement, each node's read once, to 100 levels. Null once more
 * than `upTo` nodes are under it.
 */
function levelsUnder(db: Database, top: string, upTo: number): Map<string, Row[]> | null {
  const under = new Map<string, Row[]>()
  const reached = new Set([top])
  let level = [top]
  for (let depth = 0; depth < ANCESTOR_LEVELS && level.length > 0; depth++) {
    const left = upTo === Infinity ? -1 : upTo - reached.size + 2
    level = nextLevel(statement(db, UNDER, { raw: true }).all(JSON.stringify(level), left) as Under[], under, reached)
    if (reached.size - 1 > upTo) return null
  }
  return under
}

/** One level's rows filed under the nodes they are under; the nodes met for the first time with a row under them, whose rows the next level reads. */
function nextLevel(rows: readonly Under[], under: Map<string, Row[]>, reached: Set<string>): string[] {
  const next: string[] = []
  for (const row of rows) {
    const held = under.get(row[4])
    if (held === undefined) under.set(row[4], [row])
    else held.push(row)
    if (reached.has(row[0])) continue
    reached.add(row[0])
    if (row[5] === 1) next.push(row[0])
  }
  return next
}

/** Every node under `top` in the outline's order, each at its first meeting, as a reader of the outline meets them; null past `upTo` nodes. */
function rowsUnder(db: Database, top: string, upTo: number): Row[] | null {
  const under = levelsUnder(db, top, upTo)
  if (under === null) return null
  const out: Row[] = []
  const met = new Set([top])
  const walk: Row[] = []
  // A node's rows go on the walk last first, so the first is met next.
  const stepInto = (id: string): void => {
    const rows = under.get(id) ?? []
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i]
      if (row !== undefined) walk.push(row)
    }
  }
  stepInto(top)
  for (let row = walk.pop(); row !== undefined; row = walk.pop()) {
    if (met.has(row[0])) continue
    met.add(row[0])
    out.push(row)
    stepInto(row[0])
  }
  return out
}

/** The nodes bound as a JSON list. */
const AMONG = `${NODE} WHERE n.id IN (SELECT value FROM json_each(?))`

/** The nodes above `node`, nearest first, as ANCESTOR walks them: Root and a node with no place are the top. */
function rowsAbove(db: Database, node: string): Row[] {
  const { found, placed } = readAncestor(db, node, { levels: ANCESTOR_LEVELS })
  const ids = [...placed.slice(1), ...('node' in found ? [found.node] : [])]
  const rows = new Map((statement(db, AMONG, { raw: true }).all(JSON.stringify(ids)) as Row[]).map((row) => [row[0], row]))
  return ids.flatMap((id) => {
    const row = rows.get(id)
    return row === undefined ? [] : [row]
  })
}

/** The nodes that name a node, or the nodes it links to, read by one statement: those in the list as rows, and those waiting. */
function reachedBy(db: Database, x: string, field: string | undefined, links: boolean): { rows: Row[]; waits: string[] } {
  const all = (sql: string, ...binds: string[]) => statement(db, sql, { raw: true }).all(...binds) as Reached[]
  if (links) return parted(all(LINKS, x, x, x, x, x, x))
  const read =
    field === undefined ? referring(all(REFS, x, x, x), (blocks) => all(HOLDING_BLOCKS, JSON.stringify(blocks))) : all(REFS_BY_FIELD, x, field, x, x, field)
  return parted(withoutUnplaced(db, read, x))
}

/**
 * The nodes `refs:` reaches, less the rows References leaves out for `x`: the
 * blocks of a node someone else shared that the person hasn't placed. Read
 * only when the statement's last arm (`UNDER_SHARED`) says something stands
 * under the Shared node, and that arm's row goes.
 */
function withoutUnplaced(db: Database, read: Reached[], x: string): Reached[] {
  if (read[0]?.[1] !== -1) return read
  const leftOut = leftOutOfReferences(db, true, x)
  return read.slice(1).filter(([id]) => !leftOut.has(id))
}

/**
 * The nodes `refs:` reaches, from one walk of the links to the node and the
 * values naming it: a linking block with no row is a value's own block, and
 * the holders of its values are read after, when there is one, in block order
 * with the rest. A linking block neither listed nor without a row is no way.
 */
function referring(reached: Reached[], holdersOf: (blocks: readonly string[]) => Reached[]): Reached[] {
  const blocks: string[] = []
  let ways = 0
  for (const way of reached) {
    if (way[4] === VALUE_BLOCK) blocks.push(way[0])
    else if (way[4] !== null) reached[ways++] = way
  }
  reached.length = ways
  if (blocks.length === 0) return reached
  return [...reached, ...holdersOf(blocks)].sort((a, b) => a[1] - b[1])
}

/** A node's places, the nodes under it or those above it: by one statement, or one a level; null under a node that holds more than `upTo` nodes. */
function rowsOf(db: Database, x: string, kind: 'places' | 'descendants' | 'ancestors', upTo: number): Row[] | null {
  if (kind === 'places') return once(statement(db, PLACES, { raw: true }).all(x, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID, ROOT_BLOCK_ID, x) as Row[])
  return kind === 'descendants' ? rowsUnder(db, x, upTo) : rowsAbove(db, x)
}

/**
 * A graph list read: its columns, null for a node gone; and, for the nodes
 * that name a node and the nodes it links to, those waiting: in the list
 * once they have a row or leave the Trash.
 */
export interface GraphRead {
  readonly columns: ListColumns | null
  readonly waits?: readonly string[]
}

function columnsOf(db: Database, rows: readonly Row[], mark: '.' | ',', hash: RowHash): ListColumns {
  const out = new ColumnsBuilder(hash)
  for (const [id, rowid, content, kind] of rows) out.push(id, rowid, liveCell(db, id, content, kind, mark))
  return out.done()
}

/**
 * The list a source's key names as columns, while it holds `upTo` nodes or
 * fewer; null for a longer one, which the search thread reads whole. A key
 * that names no source, and a node gone, have no columns.
 */
export function readGraphUpTo(db: Database, key: string, mark: '.' | ',', hash: RowHash, upTo: number): GraphRead | null {
  const source = formulaSourceOf(key)
  if (source === null || nodeKind(db, source.of) === undefined) return { columns: null }
  if (upTo !== Infinity && mayPass(db, source, upTo)) return null
  if (source.kind === 'refs' || source.kind === 'links') {
    const { rows, waits } = reachedBy(db, source.of, source.kind === 'refs' ? source.field : undefined, source.kind === 'links')
    return { columns: columnsOf(db, rows, mark, hash), waits }
  }
  const rows = rowsOf(db, source.of, source.kind, upTo)
  return rows === null ? null : { columns: columnsOf(db, rows, mark, hash) }
}

/** The list a source's key names, read whole: here, or on the search thread (hashed by `rowHash` there). */
export function readGraphColumns(db: Database, key: string, mark: '.' | ',', hash: RowHash = rowHash): GraphRead {
  return readGraphUpTo(db, key, mark, hash, Infinity) ?? { columns: null }
}

/** What a change set names that a graph list hears. */
export interface GraphChanges {
  readonly blocks: readonly string[]
  readonly places: readonly string[]
  readonly lists: ReadonlyArray<string | null>
  readonly fields?: readonly string[] | undefined
  readonly refs?: readonly string[] | undefined
  /** Definitions whose settings changed: a property set by a variable or a formula is read no more, and its values name nothing. */
  readonly formulaDefs?: readonly string[] | undefined
}

/** A change set's names by what they name, and the hashes a list's rows are found by. */
interface Named {
  readonly blocks: ReadonlySet<string>
  readonly places: ReadonlySet<string>
  readonly lists: ReadonlySet<string | null>
  readonly fields: ReadonlySet<string>
  readonly refs: ReadonlySet<string>
  readonly defs: boolean
  readonly hashed: { readonly places: readonly number[]; readonly lists: readonly number[] }
}

/** A change set's names, made once for every kept list it is held against. */
const NAMED = new WeakMap<GraphChanges, Named>()

function namedBy(changes: GraphChanges, hash: RowHash): Named {
  const made = NAMED.get(changes)
  if (made !== undefined) return made
  const hashes = (ids: ReadonlyArray<string | null>) => ids.flatMap((id) => (id === null ? [] : [hash(id)]))
  const named: Named = {
    blocks: new Set(changes.blocks),
    places: new Set(changes.places),
    lists: new Set(changes.lists),
    fields: new Set(changes.fields ?? []),
    refs: new Set(changes.refs ?? []),
    defs: (changes.formulaDefs ?? []).length > 0,
    hashed: { places: hashes(changes.places), lists: hashes(changes.lists) },
  }
  NAMED.set(changes, named)
  return named
}

/** A kept graph list's source, read from its key once. */
const SOURCES = new WeakMap<KeptList, FormulaSource | null>()

function sourceOfList(list: KeptList): FormulaSource | null {
  if (!list.graph) return null
  let source = SOURCES.get(list)
  if (source === undefined) {
    source = formulaSourceOf(list.node)
    SOURCES.set(list, source)
  }
  return source
}

/** Whether a row of a kept list may be one of the ids hashed: found by a binary search, with no statement. */
function holdsAny(list: KeptList, hashes: readonly number[]): boolean {
  return list.state === 'ready' && hashes.some((h) => list.rowsHashed(h).length > 0)
}

/**
 * Whether a change set touches a kept graph list, which is then read again
 * whole (D19). Every list when `blocks` names its node (trashed, restored,
 * written); then, by its kind:
 * - `refs`, when `refs` names its node, or `places` a row of it (a holder
 *   that lost its last row names itself alone);
 * - `links`, when `fields` names its node, or `places` a row of it;
 * - both, when `blocks` or `places` names a node that waits for it, or a
 *   definition's settings changed (a property set by a formula is read no
 *   more);
 * - `places` and `ancestors`, when `places` names its node or a row of it;
 * - `descendants`, when `lists` or `places` names its node or a row of it.
 * A row is found by its hash: two ids sharing one read the list again for nothing.
 */
export function graphListChange(list: KeptList, changes: GraphChanges, hash: RowHash): boolean {
  const source = sourceOfList(list)
  if (source === null) return false
  const x = source.of
  const named = namedBy(changes, hash)
  if (named.blocks.has(x)) return true
  const row = holdsAny(list, named.hashed.places)
  if (source.kind === 'refs' || source.kind === 'links') {
    if (row || named.defs || list.waits.some((id) => named.blocks.has(id) || named.places.has(id))) return true
    return source.kind === 'refs' ? named.refs.has(x) : named.fields.has(x)
  }
  if (row || named.places.has(x)) return true
  return source.kind === 'descendants' && (named.lists.has(x) || holdsAny(list, named.hashed.lists))
}

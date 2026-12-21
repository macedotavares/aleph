// What a formula reads, over the index (FX2, docs/plans/fx2-formula-rows.md
// 2.3): each row's own value as a list keeps it (`Cell`), a node's rows in
// their order in the file, the place ABOVE reads beside, and the formulas
// the workspace holds. The keeper (`formula-kept.ts`) holds what these read
// and answers FX1's `FormulaWorld` from it; the search thread reads a long
// list here too (`search-worker.ts`).
//
// What a row's text yields is `rowValue` in `@aleph/shared`, the one rule;
// a formula's value and a row whose whole text is one link (a mention row, a
// clone's wrapper) need other rows, so a cell names them and the keeper
// answers.

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, FORMULA_KIND, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, type FormulaAncestor, type FormulaAncestorBy } from '@aleph/shared'
import { DAYS_BLOCK_ID, TAGS_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'
import { calendarBlockSql, calendarDayDate, dayIso } from './calendar-blocks.js'
import { cellOf, type Cell } from './formula-cells.js'
import { ColumnsBuilder, rowHash, type ListColumns, type RowHash } from './formula-columns.js'

/** Whether `parentId` is a month of the Calendar, whose rows are days. */
function isCalendarMonth(db: Database, parentId: string): boolean {
  return (
    statement(db, 'SELECT 1 FROM placements m JOIN placements y ON y.block_id = m.parent_id WHERE m.block_id = ? AND y.parent_id = ? LIMIT 1', {
      pluck: true,
    }).get(parentId, DAYS_BLOCK_ID) !== undefined
  )
}

/** Whether the node is live: a block, out of the Trash. */
function liveNode(db: Database, id: string): boolean {
  return statement(db, 'SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)', { pluck: true }).get(id) !== undefined
}

const LIST_ROWS =
  'SELECT p.block_id, p.rowid, b.content, b.kind FROM placements p JOIN blocks b ON b.id = p.block_id ' +
  'WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid'

/** A row of a list as its read gives it: its block, its placement's rowid, its text and kind. */
type ListRow = [string, number, string, string | null]

/** Rows read, as columns, their cells read by `mark` and their ids hashed by `hash`; a month's rows dated. */
function columnsOf(db: Database, parentId: string, rows: Iterable<ListRow>, mark: '.' | ',', hash: RowHash): ListColumns {
  const out = new ColumnsBuilder(hash)
  // Asked before the rows are walked: no statement runs while a read iterates.
  const month = isCalendarMonth(db, parentId)
  for (const [block, rowid, content, kind] of rows) {
    const iso = month && kind === null ? dayIso(content) : null
    out.push(block, rowid, cellOf(content, kind, mark, iso ?? undefined))
  }
  return out.done()
}

/** A node's rows in their order in the file, the Trash's left out, as columns; null for a node gone. */
export function readListColumns(db: Database, parentId: string, mark: '.' | ',', hash: RowHash = rowHash): ListColumns | null {
  if (!liveNode(db, parentId)) return null
  // Row by row: a million rows never stand as one array of their texts.
  return columnsOf(db, parentId, statement(db, LIST_ROWS, { raw: true }).iterate(parentId) as Iterable<ListRow>, mark, hash)
}

/** A node's rows read now, each its id and cell, kept nowhere (FX4 step 7: CHILDREN read by a cell or a column's row); null for a node gone. */
export function readRowsNow(db: Database, parentId: string, mark: '.' | ','): Array<[string, Cell]> | null {
  if (!liveNode(db, parentId)) return null
  const rows = statement(db, LIST_ROWS, { raw: true }).all(parentId) as ListRow[]
  return rows.map(([block, , content, kind]) => [block, liveCell(db, block, content, kind, mark)])
}

const ROWS_OF_MANY =
  'SELECT p.parent_id, p.block_id, p.rowid, b.content, b.kind FROM placements p JOIN blocks b ON b.id = p.block_id ' +
  'WHERE p.parent_id IN (SELECT value FROM json_each(?)) AND p.block_id NOT IN (SELECT block_id FROM trash) ORDER BY p.parent_id, p.position, p.rowid'

/** The rows of several nodes read now in one statement, as `readRowsNow` reads each; a node with none has no entry. */
export function readRowsOfMany(db: Database, parents: readonly string[], mark: '.' | ','): Map<string, Array<[string, Cell]>> {
  const out = new Map<string, Array<[string, Cell]>>()
  const rows = statement(db, ROWS_OF_MANY, { raw: true }).all(JSON.stringify(parents)) as Array<[string, ...ListRow]>
  for (const [parent, block, , content, kind] of rows) {
    let of = out.get(parent)
    if (of === undefined) out.set(parent, (of = []))
    of.push([block, liveCell(db, block, content, kind, mark)])
  }
  return out
}

/** How many rows a node has, as its list counts them (`list_rows`). */
export function listLength(db: Database, parentId: string): number {
  return (statement(db, 'SELECT rows FROM list_rows WHERE parent_id = ?', { pluck: true }).get(parentId) as number | undefined) ?? 0
}

/**
 * A formula's places in one statement: its first place as `firstPlace` finds
 * it, and the lists it is a row of, each with how many of its rows it is (a
 * list counts its rows without the formula, as its sum adds them); and
 * `column`, the property definition its first place is under, when it is a
 * property's own formula (FX4 2.3), which reads each node with the property;
 * `title`, the tag its first place is under, when it is that tag's text
 * formula (backlog #31, D1), which reads each row the tag builds.
 */
export function placesOf(
  db: Database,
  block: string,
): { first: ReturnType<typeof firstPlace>; rows: Map<string, number>; column: string | null; title: string | null } {
  const rows = statement(
    db,
    'SELECT parent_id, rowid, position, parent_id NOT IN (?, ?) AND parent_id NOT IN (SELECT block_id FROM trash), ' +
      'EXISTS (SELECT 1 FROM property_definitions WHERE id = parent_id), EXISTS (SELECT 1 FROM tag_text_formulas WHERE tag_id = parent_id) FROM placements ' +
      'WHERE block_id = ? AND parent_id IS NOT NULL ORDER BY created_at, rowid',
    { raw: true },
  ).all(LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID, block) as Array<[string, number, string, number, number, number]>
  const counts = new Map<string, number>()
  let first: ReturnType<typeof firstPlace> = null
  let column: string | null = null
  let title: string | null = null
  for (const [parent, rowid, position, home, definition, titled] of rows) {
    counts.set(parent, (counts.get(parent) ?? 0) + 1)
    if (first !== null || home !== 1) continue
    first = { parent, rowid, position }
    if (definition === 1) column = parent
    if (titled === 1) title = parent
  }
  return { first, rows: counts, column, title }
}

/** The rows of `blocks` under `parentId`, live, in their order, as columns with each one's position: the rows a change set names in a long list. */
export function readNamedRows(
  db: Database,
  parentId: string,
  blocks: readonly string[],
  mark: '.' | ',',
  hash: RowHash = rowHash,
): { columns: ListColumns; positions: string[] } {
  const rows = statement(
    db,
    'SELECT p.block_id, p.rowid, b.content, b.kind, p.position FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND p.block_id IN (SELECT value FROM json_each(?)) AND p.block_id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY p.position, p.rowid',
    { raw: true },
  ).all(parentId, JSON.stringify(blocks)) as Array<[...ListRow, string]>
  return {
    columns: columnsOf(
      db,
      parentId,
      rows.map(([block, rowid, content, kind]): ListRow => [block, rowid, content, kind]),
      mark,
      hash,
    ),
    positions: rows.map((r) => r[4]),
  }
}

/** A row of a list read as a node is: its block, its text, and its read. */
export interface ListNode {
  readonly id: string
  readonly content: string
  readonly node: NodeRead
}

/** Where a read of a list's rows starts: past a placement's place, forwards or back; the Calendar's years, months and days left out with `calendar: false`. */
export interface ListFrom {
  readonly position: string
  readonly rowid: number
  readonly back: boolean
  readonly calendar?: false
}

const NODE_ROWS = (where: string, order: string) =>
  'SELECT p.block_id, b.content, b.kind, (SELECT rows FROM list_rows WHERE parent_id = p.block_id) FROM placements p JOIN blocks b ON b.id = p.block_id ' +
  `WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash)${where} ORDER BY ${order} LIMIT ?`
const NODE_ROWS_FIRST = NODE_ROWS('', 'p.position, p.rowid')
const AFTER = ' AND (p.position > ? OR (p.position = ? AND p.rowid > ?))'
const BEFORE = ' AND (p.position < ? OR (p.position = ? AND p.rowid < ?))'
const NOT_CALENDAR = ` AND NOT ${calendarBlockSql('p.block_id')}`
const NODE_ROWS_AFTER = NODE_ROWS(AFTER, 'p.position, p.rowid')
const NODE_ROWS_BEFORE = NODE_ROWS(BEFORE, 'p.position DESC, p.rowid DESC')
const NODE_ROWS_AFTER_UNDATED = NODE_ROWS(AFTER + NOT_CALENDAR, 'p.position, p.rowid')
const NODE_ROWS_BEFORE_UNDATED = NODE_ROWS(BEFORE + NOT_CALENDAR, 'p.position DESC, p.rowid DESC')

/** The read of the rows on one side of a place, the Calendar's left out or not. */
function nodeRowsFrom(from: ListFrom): string {
  if (from.calendar === false) return from.back ? NODE_ROWS_BEFORE_UNDATED : NODE_ROWS_AFTER_UNDATED
  return from.back ? NODE_ROWS_BEFORE : NODE_ROWS_AFTER
}

/**
 * Up to `limit` live rows of `parentId`, each read as a node is (`NodeRead`),
 * in one statement: its first rows in order, or those nearest a place
 * (`from`), nearest first. The formula picker's number rows under a node its
 * words name, and the rows beside a formula (FX3 2.3).
 */
export function readListNodes(db: Database, parentId: string, mark: '.' | ',', limit: number, from?: ListFrom): ListNode[] {
  const rows = (
    from === undefined
      ? statement(db, NODE_ROWS_FIRST, { raw: true }).all(parentId, limit)
      : statement(db, nodeRowsFrom(from), { raw: true }).all(parentId, from.position, from.position, from.rowid, limit)
  ) as Array<[string, string, string | null, number | null]>
  return rows.map(([id, content, kind, count]) => ({ id, content, node: { cell: liveCell(db, id, content, kind, mark), kind, rows: count ?? 0 } }))
}

/** A search node's results, each row with its cell, as columns kept by their blocks' rowids; those gone left out. */
export function readSearchColumns(db: Database, ids: readonly string[], mark: '.' | ',', hash: RowHash): ListColumns {
  const cells = readCells(db, ids, mark)
  const out = new ColumnsBuilder(hash)
  for (const id of ids) {
    const got = cells.get(id)
    const cell = got?.cell ?? null
    if (got && cell) out.push(id, got.rowid, cell)
  }
  return out.done()
}

/** A placement's place in its list, by its rowid: its position, or null when it is gone. */
export function placeOfRowid(db: Database, rowid: number): string | null {
  return (statement(db, 'SELECT position FROM placements WHERE rowid = ?', { pluck: true }).get(rowid) as string | undefined) ?? null
}

/**
 * A block's cell as a read gives it, with what says which kept rows it is: its
 * block's rowid (a search node's results are kept by it) and its placements'
 * rowids (a node's rows are). The cell is null in the Trash.
 */
export interface CellRead {
  cell: Cell | null
  rowid: number
  places: readonly number[]
}

const CELLS = 'SELECT id, rowid, content, kind, id IN (SELECT block_id FROM trash) FROM blocks WHERE id IN (SELECT value FROM json_each(?))'
const CELLS_PLACED =
  'SELECT b.id, b.rowid, b.content, b.kind, b.id IN (SELECT block_id FROM trash), ' +
  '(SELECT json_group_array(p.rowid) FROM placements p WHERE p.block_id = b.id) FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?))'

/** A live block's cell as a read finds it: a calendar day's, its date. */
export function liveCell(db: Database, id: string, content: string, kind: string | null, mark: '.' | ','): Cell {
  const day = kind === null && dayIso(content) !== null ? (calendarDayDate(db, id) ?? undefined) : undefined
  return cellOf(content, kind, mark, day)
}

/** Each named block's cell and rowid, with its placements' rowids when `placed`; null for one no block is. */
export function readCells(db: Database, ids: readonly string[], mark: '.' | ',', placed = false): Map<string, CellRead | null> {
  const out = new Map<string, CellRead | null>()
  if (ids.length === 0) return out
  const rows = statement(db, placed ? CELLS_PLACED : CELLS, { raw: true }).all(JSON.stringify(ids)) as Array<
    [string, number, string, string | null, number, string?]
  >
  for (const [id, rowid, content, kind, trashed, places] of rows) {
    out.set(id, {
      cell: trashed === 1 ? null : liveCell(db, id, content, kind, mark),
      rowid,
      places: places === undefined ? [] : (JSON.parse(places) as number[]),
    })
  }
  for (const id of ids) if (!out.has(id)) out.set(id, null)
  return out
}

const CELLS_AT = (join: string) => `WITH r(k, rid) AS (SELECT key, value FROM json_each(?)) SELECT r.k, b.id, b.content, b.kind FROM r ${join}`
const CELLS_AT_PLACED = CELLS_AT('JOIN placements p ON p.rowid = r.rid JOIN blocks b ON b.id = p.block_id')
const CELLS_AT_BLOCKS = CELLS_AT('JOIN blocks b ON b.rowid = r.rid')

/**
 * The cells of a kept list's rows, by their rowids (their blocks' for a
 * search node's results or a tag's carriers, else their placements'), in
 * one statement: the values a list keeps none of, read when a formula asks
 * (FX4 step 7, `formula-rows-asked.ts`). A row gone has none.
 */
export function readCellsAt(db: Database, byBlock: boolean, rowids: readonly number[], mark: '.' | ','): Array<Cell | undefined> {
  const out = new Array<Cell | undefined>(rowids.length).fill(undefined)
  const rows = statement(db, byBlock ? CELLS_AT_BLOCKS : CELLS_AT_PLACED, { raw: true }).all(JSON.stringify(rowids)) as Array<
    [number, string, string, string | null]
  >
  for (const [k, id, content, kind] of rows) out[k] = liveCell(db, id, content, kind, mark)
  return out
}

/** A node as the fit rule and a preview read it (FX3, docs/plans/fx3-picking-and-pointing.md 2.3): its cell, its kind, how many rows it has (`list_rows`). */
export interface NodeRead {
  readonly cell: Cell
  readonly kind: string | null
  readonly rows: number
}

const NODES =
  'SELECT b.id, b.content, b.kind, b.id IN (SELECT block_id FROM trash), (SELECT rows FROM list_rows WHERE parent_id = b.id) ' +
  'FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?))'

/** Each named node's cell, kind and count of rows, in one statement; null for one gone or in the Trash. */
export function readNodes(db: Database, ids: readonly string[], mark: '.' | ','): Map<string, NodeRead | null> {
  const out = new Map<string, NodeRead | null>()
  if (ids.length === 0) return out
  const rows = statement(db, NODES, { raw: true }).all(JSON.stringify(ids)) as Array<[string, string, string | null, number, number | null]>
  for (const [id, content, kind, trashed, count] of rows) {
    out.set(id, trashed === 1 ? null : { cell: liveCell(db, id, content, kind, mark), kind, rows: count ?? 0 })
  }
  for (const id of ids) if (!out.has(id)) out.set(id, null)
  return out
}

/** The placements of the named rowids, each with its block and its parent: the rows a long list may have lost, confirmed. */
export function readPlacementsByRowid(db: Database, rowids: readonly number[]): Map<number, { block: string; parent: string | null }> {
  const rows = statement(db, 'SELECT rowid, block_id, parent_id FROM placements WHERE rowid IN (SELECT value FROM json_each(?))', { raw: true }).all(
    JSON.stringify(rowids),
  ) as Array<[number, string, string | null]>
  return new Map(rows.map(([rowid, block, parent]) => [rowid, { block, parent }]))
}

/** A node's kind (null for none), or undefined for a node gone or in the Trash. */
export function nodeKind(db: Database, id: string): string | null | undefined {
  const row = statement(db, 'SELECT kind FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)', { raw: true }).get(id) as
    | [string | null]
    | undefined
  return row === undefined ? undefined : row[0]
}

/** A formula block as a read finds it: its text, whether it has a place of its own, and its first place's parent (FX4 2.8). */
export interface FormulaRead {
  readonly content: string
  readonly placed: boolean
  readonly parent: string | null
}

/** A block's first place's parent, '' at the top, null with no place. */
const FIRST_PARENT = "(SELECT IFNULL(parent_id, '') FROM placements WHERE block_id = blocks.id ORDER BY created_at, rowid LIMIT 1)"

/** Every live formula in the workspace, with its text and whether it is placed: one read of the kind's index. */
export function readFormulas(db: Database): Array<[string, string, boolean]> {
  const rows = statement(
    db,
    `SELECT id, content, EXISTS (SELECT 1 FROM placements WHERE block_id = blocks.id) FROM blocks WHERE kind = '${FORMULA_KIND}' AND id NOT IN (SELECT block_id FROM trash)`,
    { raw: true },
  ).all() as Array<[string, string, number]>
  return rows.map(([id, content, placed]) => [id, content, placed === 1])
}

/** Each named block that is a live formula now, with its text, whether it is placed, and its first place's parent; the others are absent. */
export function readFormulasAmong(db: Database, ids: readonly string[]): Map<string, FormulaRead> {
  if (ids.length === 0) return new Map()
  const rows = statement(
    db,
    `SELECT id, content, ${FIRST_PARENT} FROM blocks WHERE id IN (SELECT value FROM json_each(?)) AND kind = '${FORMULA_KIND}' AND id NOT IN (SELECT block_id FROM trash)`,
    { raw: true },
  ).all(JSON.stringify(ids)) as Array<[string, string, string | null]>
  return new Map(rows.map(([id, content, parent]) => [id, { content, placed: parent !== null, parent: parent === '' ? null : parent }]))
}

/** The block of row `rowid` of a kept list: a placement's for a node's rows, a block's for a search node's results; null for one gone. */
export function readRowBlock(db: Database, search: boolean, rowid: number): string | null {
  const sql = search ? 'SELECT id FROM blocks WHERE rowid = ?' : 'SELECT block_id FROM placements WHERE rowid = ?'
  return (statement(db, sql, { pluck: true }).get(rowid) as string | undefined) ?? null
}

const ROW_BLOCKS = (join: string) => `WITH r(k, rid) AS (SELECT key, value FROM json_each(?)) SELECT r.k, ${join}`
const ROW_BLOCKS_PLACED = ROW_BLOCKS('p.block_id FROM r JOIN placements p ON p.rowid = r.rid')
const ROW_BLOCKS_BY_BLOCK = ROW_BLOCKS('b.id FROM r JOIN blocks b ON b.rowid = r.rid')

/** The blocks of rows of a kept list, by the list's rowids, in one statement (FX6: a list result's nodes): as `readRowBlock` reads one; null for a row gone. */
export function readRowBlocks(db: Database, byBlock: boolean, rowids: readonly number[]): Array<string | null> {
  const out = new Array<string | null>(rowids.length).fill(null)
  if (rowids.length === 0) return out
  const rows = statement(db, byBlock ? ROW_BLOCKS_BY_BLOCK : ROW_BLOCKS_PLACED, { raw: true }).all(JSON.stringify(rowids)) as Array<[number, string]>
  for (const [k, id] of rows) out[k] = id
  return out
}

/**
 * Where ABOVE reads beside a node (2.3): its first place, the oldest live
 * placement whose parent is neither the Library nor Favorites, as its
 * parent, its placement's rowid and its position; null with none.
 */
export function firstPlace(db: Database, id: string): { parent: string; rowid: number; position: string } | null {
  const row = statement(
    db,
    'SELECT parent_id, rowid, position FROM placements WHERE block_id = ? AND parent_id IS NOT NULL AND parent_id NOT IN (?, ?) ' +
      'AND parent_id NOT IN (SELECT block_id FROM trash) ORDER BY created_at, rowid LIMIT 1',
    { raw: true },
  ).get(id, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID) as [string, number, string] | undefined
  return row === undefined ? null : { parent: row[0], rowid: row[1], position: row[2] }
}

/** A chain read stops after this many levels: a guard against a ring of placements, past it the top (#1576, D5). */
export const ANCESTOR_LEVELS = 100

/** Node `x`'s step up: its first place's parent, by `firstPlace`'s rule; read with `@library` and `@favorites`. */
export const STEP_UP = (x: string): string =>
  `SELECT p.parent_id FROM placements p WHERE p.block_id = ${x} AND p.parent_id IS NOT NULL AND p.parent_id NOT IN (@library, @favorites) ` +
  'AND p.parent_id NOT IN (SELECT block_id FROM trash) ORDER BY p.created_at, p.rowid LIMIT 1'

/** Whether node `x` carries a tag of `names`. */
const CARRIES = (x: string) => `EXISTS (SELECT 1 FROM block_tags bt WHERE bt.block_id = ${x} AND bt.tag IN (SELECT name FROM names))`

/** The tag's state, 1 live and 2 trashed, null for no tag; and its lineage's blocks. */
const TAG_STATE =
  `(SELECT CASE WHEN b.id IN (SELECT block_id FROM trash) THEN 2 ELSE 1 END FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = '${TAGS_BLOCK_ID}' WHERE b.id = @tag AND b.content != ''), ` +
  '(SELECT json_group_array(id) FROM down)'

/**
 * The chains above `@nodes` in one statement (#1576, D17): each node's step
 * up, then the chain above each parent once, however many nodes share it (a
 * column's rows mostly do), each step the first place, to `@max` levels, to
 * Root or to a node with no place; with `@tag`, stopping at the first node
 * carrying a tag at or below it by Extends (the names read here, as
 * `formula-tag-lists.ts` reads them). The step up is materialized, read
 * once a node (a statement of 64 nodes took twice as long without). Rows of kind 0 name a node's parent,
 * rows of kind 1 the chain above a parent, depth 1 the parent; the first
 * row, of kind -1, the tag's state and its lineage's blocks.
 */
const CHAIN =
  'WITH RECURSIVE ' +
  `t(name) AS (SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = '${TAGS_BLOCK_ID}' ` +
  "WHERE b.id = @tag AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash)), " +
  'names(name) AS (SELECT name FROM t UNION SELECT l.tag FROM tag_lineage l JOIN t ON l.ancestor = t.name), ' +
  'down(id) AS (SELECT @tag WHERE @tag IS NOT NULL UNION SELECT e.tag_id FROM tag_extends e JOIN down ON e.parent_id = down.id), ' +
  `first(start, id) AS MATERIALIZED (SELECT value, (${STEP_UP('value')}) FROM json_each(@nodes)), ` +
  `up(start, id, depth) AS (SELECT DISTINCT id, id, 1 FROM first WHERE id IS NOT NULL UNION ALL SELECT up.start, (${STEP_UP('up.id')}), up.depth + 1 FROM up ` +
  `WHERE up.id IS NOT NULL AND up.id != @root AND up.depth < @max AND NOT ${CARRIES('up.id')}) ` +
  `SELECT -1, '', NULL, 0, 0, ${TAG_STATE} UNION ALL SELECT 0, start, id, 0, 0, NULL, NULL FROM first ` +
  `UNION ALL SELECT 1, up.start, up.id, up.depth, ${CARRIES('up.id')}, NULL, NULL FROM up ORDER BY 1, 2, 4`

/** What a chain read found and walked: the node, or why none; the nodes walked below it (THIS first), those whose tags it checked, and the tag's lineage's blocks. */
export interface AncestorRead {
  readonly found: FormulaAncestor
  readonly placed: readonly string[]
  readonly tagged: readonly string[]
  readonly lineage: readonly string[]
}

/** The node above `node` that `by` names, each step its first place, in one statement; Root and a node with no place are the top. */
export function readAncestor(db: Database, node: string, by: FormulaAncestorBy): AncestorRead {
  return readAncestorsOf(db, [node], by).get(node) ?? { found: { none: 'top' }, placed: [], tagged: [], lineage: [] }
}

/** `readAncestor` for each of `nodes`, in one statement: a computed column's batch of rows (#1576, step 3). */
export function readAncestorsOf(db: Database, nodes: readonly string[], by: FormulaAncestorBy): Map<string, AncestorRead> {
  const tag = 'tag' in by ? by.tag : null
  const levels = 'levels' in by ? by.levels : null
  const max = levels === null ? ANCESTOR_LEVELS : Math.min(levels, ANCESTOR_LEVELS)
  const rows = statement(db, CHAIN, { raw: true }).all({
    nodes: JSON.stringify([...new Set(nodes)]),
    tag,
    max,
    root: ROOT_BLOCK_ID,
    library: LIBRARY_BLOCK_ID,
    favorites: FAVORITES_BLOCK_ID,
  }) as Array<[-1 | 0 | 1, string, string | null, number, number, number | null, string | null]>
  const out = new Map<string, AncestorRead>()
  const state = rows[0]?.[5] ?? null
  const lineage = tag === null ? [] : (JSON.parse(rows[0]?.[6] ?? '[]') as string[])
  if (tag !== null && state !== 1) {
    for (const node of nodes) out.set(node, { found: { none: state === 2 ? 'gone' : 'not-a-tag' }, placed: [], tagged: [], lineage })
    return out
  }
  for (const [node, chain] of chainsOf(rows)) out.set(node, { ...walkChain(chain, levels), lineage })
  return out
}

/** Each node's chain from the statement's rows: the node, then the chain above its parent, shared by its siblings. */
function chainsOf(rows: ReadonlyArray<readonly [number, string, string | null, number, number, ...unknown[]]>): Map<string, ChainRow[]> {
  const parents = new Map<string, string | null>()
  const above = new Map<string, ChainRow[]>()
  for (const [kind, start, id, , carries] of rows) {
    if (kind === 0) parents.set(start, id)
    else if (kind === 1) {
      const chain = above.get(start)
      if (chain === undefined) above.set(start, [[id, carries]])
      else chain.push([id, carries])
    }
  }
  const out = new Map<string, ChainRow[]>()
  for (const [node, parent] of parents) out.set(node, [[node, 0], ...(parent === null ? [] : (above.get(parent) ?? []))])
  return out
}

/** A step of a chain: a node, and whether it carries the tag. */
type ChainRow = readonly [string | null, number]

/** The chain's rows walked up to the node `levels` up, or with none the first carrying the tag; Root and no place are the top. */
function walkChain(rows: readonly ChainRow[], levels: number | null): Omit<AncestorRead, 'lineage'> {
  const placed: string[] = []
  const tagged: string[] = []
  const none = levels === null ? 'untagged' : 'top'
  for (const [depth, [id, carries]] of rows.entries()) {
    if (id === null || id === ROOT_BLOCK_ID) break
    if (depth > 0) {
      if (levels === null) tagged.push(id)
      if (levels === null ? carries === 1 : depth === levels) return { found: { node: id }, placed, tagged }
    }
    placed.push(id)
  }
  return { found: { none }, placed, tagged }
}

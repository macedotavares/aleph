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
import { FAVORITES_BLOCK_ID, FORMULA_KIND, LIBRARY_BLOCK_ID, rowValue, type FormulaValue } from '@aleph/shared'
import { DAYS_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'
import { calendarDayDate, dayIso } from './calendar-blocks.js'
import { soleLinkTarget } from './canonical.js'

/** What a row yields of itself, as a list keeps it in a byte: its number, nothing, another value, a formula's result, or a link's target's value. */
export const CELL_NUMBER = 0
export const CELL_EMPTY = 1
export const CELL_VALUE = 2
export const CELL_FORMULA = 3
export const CELL_LINK = 4

/** One row's own value: a number, nothing, a value of another kind, a formula (the keeper's), a link (its target's). */
export type Cell =
  | { readonly kind: typeof CELL_NUMBER; readonly num: number }
  | { readonly kind: typeof CELL_EMPTY }
  | { readonly kind: typeof CELL_VALUE; readonly value: FormulaValue }
  | { readonly kind: typeof CELL_FORMULA }
  | { readonly kind: typeof CELL_LINK; readonly target: string }

const EMPTY_CELL: Cell = { kind: CELL_EMPTY }
const FORMULA_CELL: Cell = { kind: CELL_FORMULA }

/** The cell of a row whose text is `content` and kind `kind`, read by the workspace's decimal mark; `day` its date when it is a calendar day. */
export function cellOf(content: string, kind: string | null, mark: '.' | ',', day?: string): Cell {
  if (kind === FORMULA_KIND) return FORMULA_CELL
  if (kind === null && content.startsWith('[[')) {
    const target = soleLinkTarget(content)
    if (target !== null) return { kind: CELL_LINK, target }
  }
  const value = rowValue(content, mark, day)
  if (value.kind === 'number') return { kind: CELL_NUMBER, num: value.value }
  if (value.kind === 'empty') return EMPTY_CELL
  return { kind: CELL_VALUE, value }
}

/**
 * A list's rows as columns: each row's block and placement rowid in the
 * list's order, its cell's kind and number, and the value or target of the
 * rows whose cell is no number, by block. What a whole read answers, sent
 * between threads.
 */
export interface ListColumns {
  blocks: string[]
  rowids: number[]
  kinds: number[]
  nums: number[]
  own: Array<[string, FormulaValue | string]>
}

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

/** Rows read, as columns, their cells read by `mark`; a month's rows dated. */
function columnsOf(db: Database, parentId: string, rows: readonly ListRow[], mark: '.' | ','): ListColumns {
  const out: ListColumns = { blocks: [], rowids: [], kinds: [], nums: [], own: [] }
  let month: boolean | null = null
  for (const [block, rowid, content, kind] of rows) {
    const iso = kind === null ? dayIso(content) : null
    if (iso !== null) month ??= isCalendarMonth(db, parentId)
    const cell = cellOf(content, kind, mark, iso !== null && month === true ? iso : undefined)
    out.blocks.push(block)
    out.rowids.push(rowid)
    out.kinds.push(cell.kind)
    out.nums.push(cell.kind === CELL_NUMBER ? cell.num : 0)
    if (cell.kind === CELL_VALUE) out.own.push([block, cell.value])
    else if (cell.kind === CELL_LINK) out.own.push([block, cell.target])
  }
  return out
}

/** A node's rows in their order in the file, the Trash's left out, as columns; null for a node gone. */
export function readListColumns(db: Database, parentId: string, mark: '.' | ','): ListColumns | null {
  if (!liveNode(db, parentId)) return null
  return columnsOf(db, parentId, statement(db, LIST_ROWS, { raw: true }).all(parentId) as ListRow[], mark)
}

/** How many rows a node has, as its list counts them (`list_rows`). */
export function listLength(db: Database, parentId: string): number {
  return (statement(db, 'SELECT rows FROM list_rows WHERE parent_id = ?', { pluck: true }).get(parentId) as number | undefined) ?? 0
}

/** The rows of `blocks` under `parentId`, live, in their order, as columns with each one's position: the rows a change set names in a long list. */
export function readNamedRows(db: Database, parentId: string, blocks: readonly string[], mark: '.' | ','): { columns: ListColumns; positions: string[] } {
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
    ),
    positions: rows.map((r) => r[4]),
  }
}

/** A placement's place in its list, by its rowid: its position, or null when it is gone. */
export function placeOfRowid(db: Database, rowid: number): string | null {
  return (statement(db, 'SELECT position FROM placements WHERE rowid = ?', { pluck: true }).get(rowid) as string | undefined) ?? null
}

/** Each named block's cell, or null for one gone or in the Trash. */
export function readCells(db: Database, ids: readonly string[], mark: '.' | ','): Map<string, Cell | null> {
  const out = new Map<string, Cell | null>()
  if (ids.length === 0) return out
  const rows = statement(db, 'SELECT id, content, kind, id IN (SELECT block_id FROM trash) FROM blocks WHERE id IN (SELECT value FROM json_each(?))', {
    raw: true,
  }).all(JSON.stringify(ids)) as Array<[string, string, string | null, number]>
  for (const [id, content, kind, trashed] of rows) {
    if (trashed === 1) {
      out.set(id, null)
      continue
    }
    const iso = kind === null ? dayIso(content) : null
    const day = iso === null ? undefined : (calendarDayDate(db, id) ?? undefined)
    out.set(id, cellOf(content, kind, mark, day))
  }
  for (const id of ids) if (!out.has(id)) out.set(id, null)
  return out
}

/** A node's kind (null for none), or undefined for a node gone or in the Trash. */
export function nodeKind(db: Database, id: string): string | null | undefined {
  const row = statement(db, 'SELECT kind FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)', { raw: true }).get(id) as
    | [string | null]
    | undefined
  return row === undefined ? undefined : row[0]
}

/** Every live formula in the workspace, with its text: one read of the kind's index. */
export function readFormulas(db: Database): Array<[string, string]> {
  return statement(db, `SELECT id, content FROM blocks WHERE kind = '${FORMULA_KIND}' AND id NOT IN (SELECT block_id FROM trash)`, {
    raw: true,
  }).all() as Array<[string, string]>
}

/** Each named block that is a live formula now, with its text; the others are absent. */
export function readFormulasAmong(db: Database, ids: readonly string[]): Map<string, string> {
  if (ids.length === 0) return new Map()
  const rows = statement(
    db,
    `SELECT id, content FROM blocks WHERE id IN (SELECT value FROM json_each(?)) AND kind = '${FORMULA_KIND}' AND id NOT IN (SELECT block_id FROM trash)`,
    { raw: true },
  ).all(JSON.stringify(ids)) as Array<[string, string]>
  return new Map(rows)
}

/**
 * Where ABOVE reads beside a node (2.3): its first place, the oldest live
 * placement whose parent is neither the Library nor Favorites, as its
 * parent and its placement's rowid; null with none.
 */
export function firstPlace(db: Database, id: string): { parent: string; rowid: number } | null {
  const row = statement(
    db,
    'SELECT parent_id, rowid FROM placements WHERE block_id = ? AND parent_id IS NOT NULL AND parent_id NOT IN (?, ?) ' +
      'AND parent_id NOT IN (SELECT block_id FROM trash) ORDER BY created_at, rowid LIMIT 1',
    { raw: true },
  ).get(id, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID) as [string, number] | undefined
  return row === undefined ? null : { parent: row[0], rowid: row[1] }
}

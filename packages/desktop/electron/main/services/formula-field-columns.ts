// The properties a formula reads across a list's rows (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.13): `SUM([[#invoice]][Total])`.
//
// A kept list holds a column for each property read across it
// (`FieldColumn` in `formula-columns.ts`), row for row with the list:
// - a stored property's row is its first value's cell, as a link to the value
//   block reads it, and the value block's hash, read for the rows named in one
//   statement by their rowids (`readFieldRows`): here, or on the search thread
//   past 5,000 rows. The order of 2.9 holds: a node without the property is
//   empty, a Set by variable gives its date;
// - a computed property's row is the property's formula worked out with THIS
//   its node, kept as a cell kind and a number, under the stack key
//   `list:<list> <definition>` (`columnKey`). THIS's properties are read from
//   the list's own columns, so a plain formula costs no statement a row.
//
// A row is read or worked out again when a formula next reads it: its node
// named in `fields`, `tags`, `blocks` or `lists`, or its value block in
// `blocks`, makes it stale, found by the hashes with no statement.

import type { Database } from 'better-sqlite3'
import { FORMULA_ERRORS, evaluateFormula, rowValue, type FieldSetBy, type FormulaOptions, type FormulaValue } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { CELL_EMPTY, CELL_FORMULA, CELL_LINK, CELL_NUMBER, CELL_VALUE, cellOf, type Cell } from './formula-cells.js'
import { FieldColumn, rowHash, type KeptList, type RowHash } from './formula-columns.js'
import { RowEvaluating, type Evaluating, type KeeperReads } from './formula-evaluating.js'
import { BINDING_TAGS, variableValue, type DefState, type KeptF, type Reads } from './formula-fields.js'
import type { Ctx } from './context.js'

/** A computed property's column across a list: its key on the keeper's stack and among the values read. */
export function columnKey(list: string, def: string): string {
  return `list:${list} ${def}`
}

/** Whether a key is a list's column. */
export function isColumnKey(key: string): boolean {
  return key.startsWith('list:')
}

/** The list and the definition a column's key names. */
export function columnKeyParts(key: string): { list: string; def: string } | null {
  if (!isColumnKey(key)) return null
  const space = key.indexOf(' ')
  return space < 0 ? null : { list: key.slice(5, space), def: key.slice(space + 1) }
}

/** A stored property read for some rows of a list, sent between threads. */
export interface FieldRequest {
  /** Whether the rows are kept by their blocks' rowids (a search node's results, a tag's carriers), else by their placements'. */
  readonly byBlock: boolean
  readonly rowids: readonly number[]
  readonly def: string
  readonly setBy: FieldSetBy | null
  readonly mark: '.' | ','
  readonly zone: string | null
}

/** What `readFieldRows` gives, by the request's rows: each one's cell kind, number and value block's hash, the values and links of those that are no number, the formula values' ids. */
export interface FieldRead {
  readonly kinds: Uint8Array
  readonly nums: Float64Array
  readonly hashes: Int32Array
  readonly own: Array<[number, FormulaValue | string]>
  readonly formulas: Array<[number, string]>
}

const fieldRows = (join: string) =>
  'WITH r(k, rid) AS (SELECT key, value FROM json_each(@rows)) ' +
  'SELECT r.k, b.created_at, b.updated_at, b.closed_at, ' +
  'EXISTS (SELECT 1 FROM block_properties WHERE block_id = b.id AND property_id = @def) ' +
  `OR EXISTS (SELECT 1 FROM block_tags WHERE block_id = b.id AND tag IN (${BINDING_TAGS})), ` +
  'v.ref_block_id, v.value, vb.content, vb.kind, vb.id IN (SELECT block_id FROM trash) ' +
  `FROM r ${join} LEFT JOIN block_property_values v ON v.id = (` +
  'SELECT fv.id FROM block_properties bp JOIN block_property_values fv ON fv.property_id = bp.id ' +
  'WHERE bp.block_id = b.id AND bp.property_id = @def ORDER BY fv.position, fv.rowid LIMIT 1) ' +
  'LEFT JOIN blocks vb ON vb.id = v.ref_block_id'
const FIELD_ROWS_PLACED = fieldRows('JOIN placements p ON p.rowid = r.rid JOIN blocks b ON b.id = p.block_id')
const FIELD_ROWS_BY_BLOCK = fieldRows('JOIN blocks b ON b.rowid = r.rid')

type FieldRow = [number, number, number, number | null, number, string | null, string | null, string | null, string | null, number | null]

const EMPTY_CELL: Cell = { kind: CELL_EMPTY }
const EMPTY_VALUE: FormulaValue = { kind: 'empty' }

/** A row's value as the read gives it, by 2.9's order: its cell, a formula value's id, its value block's hash. */
function rowCell(row: FieldRow, req: FieldRequest, hash: RowHash): { cell: Cell; formula: string | null; hash: number } {
  const [, created, updated, closed, has, ref, text, content, kind, trashed] = row
  if (has !== 1) return { cell: EMPTY_CELL, formula: null, hash: 0 }
  if (req.setBy !== null && req.setBy !== 'formula')
    return { cell: computedCell(variableValue(req.setBy, { created, updated, closed }, req.zone)), formula: null, hash: 0 }
  if (ref !== null) {
    if (content === null) return { cell: EMPTY_CELL, formula: null, hash: hash(ref) }
    if (trashed === 1) return { cell: { kind: CELL_VALUE, value: FORMULA_ERRORS.trashed }, formula: null, hash: hash(ref) }
    const cell = cellOf(content, kind, req.mark)
    return { cell, formula: cell.kind === CELL_FORMULA ? ref : null, hash: hash(ref) }
  }
  return { cell: text === null ? EMPTY_CELL : computedCell(rowValue(text, req.mark)), formula: null, hash: 0 }
}

/** A stored property for the request's rows, in one statement; a row gone is empty. */
export function readFieldRows(db: Database, req: FieldRequest, hash: RowHash = rowHash): FieldRead {
  const n = req.rowids.length
  const out: FieldRead = { kinds: new Uint8Array(n).fill(CELL_EMPTY), nums: new Float64Array(n), hashes: new Int32Array(n), own: [], formulas: [] }
  if (n === 0) return out
  const rows = statement(db, req.byBlock ? FIELD_ROWS_BY_BLOCK : FIELD_ROWS_PLACED, { raw: true }).all({
    rows: JSON.stringify(req.rowids),
    def: req.def,
  }) as FieldRow[]
  for (const row of rows) {
    const k = row[0]
    const { cell, formula, hash: h } = rowCell(row, req, hash)
    out.kinds[k] = cell.kind
    out.hashes[k] = h
    if (cell.kind === CELL_NUMBER) out.nums[k] = cell.num
    else if (cell.kind === CELL_VALUE) out.own.push([k, cell.value])
    else if (cell.kind === CELL_LINK) out.own.push([k, cell.target])
    else if (formula !== null) out.formulas.push([k, formula])
  }
  return out
}

/** A row's cell from what a read carries of it. */
function readCell(kind: number, num: number, own: FormulaValue | string | undefined): Cell {
  if (kind === CELL_NUMBER) return { kind, num }
  if (kind === CELL_FORMULA) return { kind }
  if (kind === CELL_LINK && typeof own === 'string') return { kind, target: own }
  if (kind === CELL_VALUE && own !== undefined && typeof own !== 'string') return { kind, value: own }
  return EMPTY_CELL
}

/** A read set into the column, `rows` the column's rows the request named, in its order. */
function applyFieldRead(column: FieldColumn, rows: readonly number[], read: FieldRead): void {
  const own = new Map(read.own)
  const formulas = new Map(read.formulas)
  for (let k = 0; k < rows.length; k++) {
    const i = rows[k] ?? 0
    column.set(i, readCell(read.kinds[k] ?? CELL_EMPTY, read.nums[k] ?? 0, own.get(k)), formulas.get(k) ?? null, read.hashes[k] ?? 0)
  }
}

/** A computed row's value as a column keeps it. */
function computedCell(value: FormulaValue): Cell {
  if (value.kind === 'number') return { kind: CELL_NUMBER, num: value.value }
  if (value.kind === 'empty') return EMPTY_CELL
  return { kind: CELL_VALUE, value }
}

const rowHolders = (join: string) =>
  'WITH r(k, rid) AS (SELECT key, value FROM json_each(@rows)) SELECT r.k, b.id, ' +
  'EXISTS (SELECT 1 FROM block_properties WHERE block_id = b.id AND property_id = @def) ' +
  `OR EXISTS (SELECT 1 FROM block_tags WHERE block_id = b.id AND tag IN (${BINDING_TAGS})) FROM r ${join}`
const ROW_HOLDERS_PLACED = rowHolders('JOIN placements p ON p.rowid = r.rid JOIN blocks b ON b.id = p.block_id')
const ROW_HOLDERS_BY_BLOCK = rowHolders('JOIN blocks b ON b.rowid = r.rid')

/** The nodes of a list's rows by their rowids, each with whether it has the property, in one statement; null for a row gone. */
function readRowHolders(db: Database, byBlock: boolean, rowids: readonly number[], def: string): Array<{ id: string; has: boolean } | null> {
  const out = new Array<{ id: string; has: boolean } | null>(rowids.length).fill(null)
  if (rowids.length === 0) return out
  const rows = statement(db, byBlock ? ROW_HOLDERS_BY_BLOCK : ROW_HOLDERS_PLACED, { raw: true }).all({ rows: JSON.stringify(rowids), def }) as Array<
    [number, string, number]
  >
  for (const [k, id, has] of rows) out[k] = { id, has: has === 1 }
  return out
}

/** What a column's stored read asks of the keeper: where a long one is read, and what lands it. */
export interface StoredReads {
  readonly mark: '.' | ','
  readonly zone: string | null
  readonly hash: RowHash
  /** Rows past which a read goes to the search thread, where there is one. */
  readonly thread: number
  /** The read on the search thread; null where there is none. */
  readonly fieldRows: ((req: FieldRequest) => Promise<FieldRead | null>) | null
  /** `read` out, `land` given its result when it comes back to a keeper still open; the list's readers worked out then. */
  late(list: KeptList, read: () => Promise<FieldRead>, land: (read: FieldRead | null) => void): void
}

/** What a computed column's rows are worked out with. */
export interface RowWork {
  readonly keeper: KeeperReads
  readonly ctx: Ctx
  readonly today: string
  readonly options: FormulaOptions
}

/** A column's reads as its rows add to them: sets the column owns, grown in place. */
interface ColumnReads {
  values: Set<string>
  lists: Set<string>
  whole: Set<string>
  clock: boolean
  holders: Set<string>
  defs: Set<string>
}

const noReads = (): ColumnReads => ({ values: new Set(), lists: new Set(), whole: new Set(), clock: false, holders: new Set(), defs: new Set() })

/** What a batch of rows read: the column's reads, and those of them new with the batch, for the keeper to index alone. */
export interface BuiltReads {
  readonly union: Reads
  readonly added: Reads
}

/**
 * What one row read, added to the column's and to the batch's new ones, its
 * node's own properties and value left out (a change to them names the row,
 * worked out again alone), and the column itself (a row reading its own
 * property is a cycle). In place: a column of a million rows costs a
 * million additions, never a copy a row.
 */
function addRow(
  union: ColumnReads,
  added: ColumnReads,
  row: Evaluating,
  ran: { values: ReadonlySet<string>; clock: boolean },
  own: { holder: string; key: string },
): void {
  const add = (field: 'values' | 'lists' | 'whole' | 'holders' | 'defs', from: Iterable<string>, mine: boolean) => {
    for (const id of from) {
      if (mine && (id === own.holder || id === own.key)) continue
      if (union[field].has(id)) continue
      union[field].add(id)
      added[field].add(id)
    }
  }
  add('values', ran.values, true)
  add('values', row.values, true)
  // A row's own rows (`CHILDREN`) stay among the lists read: the keeper keeps them, and a read of them that lands works the column out again.
  add('lists', row.lists, false)
  add('whole', row.whole, false)
  add('holders', row.holders, true)
  add('defs', row.defs, true)
  if (ran.clock && !union.clock) union.clock = added.clock = true
}

/**
 * The property columns of the keeper's lists: each computed one's entry,
 * kept under its key as a formula is, so the keeper's reverse maps mark it
 * stale when what its rows read changes.
 */
export class ColumnWork {
  private readonly entries = new Map<string, KeptF>()
  /** Each entry's reads, owned here so a batch adds to them in place; one no longer the entry's starts afresh. */
  private readonly unions = new Map<string, ColumnReads>()

  reset(): void {
    this.entries.clear()
    this.unions.clear()
  }

  /** A computed column's entry, by its key. */
  entry(key: string): KeptF | undefined {
    return this.entries.get(key)
  }

  /** How many columns' entries are kept. */
  count(): number {
    return this.entries.size
  }

  /** The column of `def` across `list`, made with every row stale when there is none. */
  of(list: KeptList, def: string, computed: boolean): FieldColumn {
    let column = list.columns.get(def)
    if (column?.computed !== computed) {
      column = new FieldColumn(def, computed, list.length)
      list.columns.set(def, column)
    }
    return column
  }

  /** A computed column's entry, made when there is none: its reads are its rows'. */
  entryOf(key: string): KeptF {
    let f = this.entries.get(key)
    if (f === undefined) this.entries.set(key, (f = { id: key, content: '', parsed: null, value: EMPTY_VALUE, stale: false, reads: null }))
    return f
  }

  /** A stored column's stale rows read: here in one statement, or on the search thread past its length. */
  refresh(db: Database, list: KeptList, column: FieldColumn, setBy: FieldSetBy | null, how: StoredReads): void {
    if (column.out || column.stale === 0) return
    const rows = column.staleRows()
    const req: FieldRequest = { byBlock: list.byBlock, rowids: rows.map((i) => list.rowids[i] ?? 0), def: column.def, setBy, mark: how.mark, zone: how.zone }
    if (how.fieldRows === null || rows.length <= how.thread) {
      applyFieldRead(column, rows, readFieldRows(db, req, how.hash))
      return
    }
    column.out = true
    const version = list.version
    how.late(
      list,
      async () => (await how.fieldRows?.(req)) ?? readFieldRows(db, req, how.hash),
      (read) => {
        column.out = false
        // Read for rows the list has since moved: they stay stale, and are read again.
        if (read !== null && list.version === version && list.columns.get(column.def) === column) applyFieldRead(column, rows, read)
      },
    )
  }

  /**
   * A computed column's rows worked out, THIS each one's node: a node
   * without the property empty, a row whose read is out left stale. What
   * they read is added to the entry's reads, which `setReads` indexes.
   */
  build(work: RowWork, list: KeptList, column: FieldColumn, formula: DefState['column'], rows: readonly number[]): BuiltReads {
    const key = columnKey(list.node, column.def)
    let union = this.unions.get(key)
    if (union === undefined || this.entryOf(key).reads !== union) this.unions.set(key, (union = noReads()))
    const added = noReads()
    const holders = readRowHolders(
      work.ctx.db,
      list.byBlock,
      rows.map((i) => list.rowids[i] ?? 0),
      column.def,
    )
    for (let k = 0; k < rows.length; k++) {
      const i = rows[k] ?? 0
      const holder = holders[k]
      if (holder === null || holder === undefined || !holder.has || formula === null) {
        column.set(i, EMPTY_CELL, null, 0)
        continue
      }
      if (formula.parsed === null) {
        column.set(i, computedCell(FORMULA_ERRORS.parse), null, 0)
        continue
      }
      const world = new RowEvaluating(work.keeper, work.ctx, holder.id, work.today, { list, i })
      const ran = evaluateFormula(formula.parsed, world, work.options)
      // A row whose read is out stays stale; what it read is kept all the same, so its landing works the column out again.
      if (!world.pending) column.set(i, computedCell(ran.value), null, 0)
      addRow(union, added, world, ran.reads, { holder: holder.id, key })
    }
    return { union, added }
  }

  /** The rows worked out while a cycle ran through the column: each shows `#REF!`. */
  cycle(column: FieldColumn, rows: readonly number[]): void {
    for (const i of rows) column.set(i, computedCell(FORMULA_ERRORS.cycle), null, 0)
  }

  /** The columns of the definitions named let go on every list, with their entries; the entries let go are given to `drop`. */
  dropDefs(lists: Iterable<KeptList>, defs: readonly string[], drop: (f: KeptF) => void): void {
    if (defs.length === 0) return
    for (const list of lists) {
      for (const def of defs) {
        list.columns.delete(def)
        this.dropEntry(columnKey(list.node, def), drop)
      }
    }
  }

  /** The entries of columns no list holds any more, let go. */
  dropUnheld(lists: ReadonlyMap<string, KeptList>, drop: (f: KeptF) => void): void {
    for (const key of [...this.entries.keys()]) {
      const parts = columnKeyParts(key)
      const column = parts === null ? undefined : lists.get(parts.list)?.columns.get(parts.def)
      if (column?.computed !== true) this.dropEntry(key, drop)
    }
  }

  private dropEntry(key: string, drop: (f: KeptF) => void): void {
    const f = this.entries.get(key)
    if (f === undefined) return
    drop(f)
    this.entries.delete(key)
    this.unions.delete(key)
  }
}

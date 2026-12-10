// What a row yields of itself, as a formula's keeper keeps it (FX2,
// docs/plans/fx2-formula-rows.md 2.3): its number, nothing, another value, a
// formula (whose result the keeper holds), or the node its one link names.
// What a row's text yields is `rowValue` in `@aleph/shared`, the one rule.
//
// A column keeps a row as a byte and a number (`packCell`, FX4 step 7): what
// kind of value it is, and the number, the date or the truth it holds. Text,
// a link's target and any other value are kept nowhere: the byte says a row
// is one, which is all COUNTA and the other aggregates read, and its block
// is read when a formula asks for the value itself.

import { FORMULA_KIND, formulaDateOfDayNumber, formulaDayNumber, rowValue, type FormulaCellKind, type FormulaValue } from '@aleph/shared'
import { soleLinkTarget } from './canonical.js'

/** What a row yields of itself, as a list keeps it in a byte: its number, nothing, another value, a formula's result, or a link's target's value. */
export const CELL_NUMBER = 0
export const CELL_EMPTY = 1
export const CELL_VALUE = 2
export const CELL_FORMULA = 3
export const CELL_LINK = 4

/** A column's bytes beyond a cell's kinds: text, a date held as its day's number (with a time or without), a truth held as 1 or 0. `CELL_VALUE` in a column is any other value. */
export const CELL_TEXT = 5
export const CELL_DATE = 6
export const CELL_DATE_TIME = 7
export const CELL_BOOLEAN = 8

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

/** A cell as a column keeps it: its byte and its number. A date is held only when its day's number gives it back whole. */
export function packCell(cell: Cell): { kind: number; num: number } {
  if (cell.kind === CELL_NUMBER) return { kind: CELL_NUMBER, num: cell.num }
  if (cell.kind !== CELL_VALUE) return { kind: cell.kind, num: 0 }
  const v = cell.value
  switch (v.kind) {
    case 'number':
      return { kind: CELL_NUMBER, num: v.value }
    case 'empty':
      return { kind: CELL_EMPTY, num: 0 }
    case 'text':
      return { kind: CELL_TEXT, num: 0 }
    case 'boolean':
      return { kind: CELL_BOOLEAN, num: v.value ? 1 : 0 }
    case 'date': {
      const n = formulaDayNumber(v)
      const back = formulaDateOfDayNumber(n, v.minutes !== undefined)
      const whole = back.kind === 'date' && back.day === v.day && back.minutes === v.minutes
      return whole ? { kind: v.minutes === undefined ? CELL_DATE : CELL_DATE_TIME, num: n } : { kind: CELL_VALUE, num: 0 }
    }
    case 'error':
      return { kind: CELL_VALUE, num: 0 }
  }
}

/** The cell a column's byte and number hold; null for text, a link's target or another value, which the column doesn't hold. */
export function unpackCell(kind: number, num: number): Cell | null {
  switch (kind) {
    case CELL_NUMBER:
      return { kind: CELL_NUMBER, num }
    case CELL_EMPTY:
      return EMPTY_CELL
    case CELL_FORMULA:
      return FORMULA_CELL
    case CELL_DATE:
    case CELL_DATE_TIME:
      return { kind: CELL_VALUE, value: formulaDateOfDayNumber(num, kind === CELL_DATE_TIME) }
    case CELL_BOOLEAN:
      return { kind: CELL_VALUE, value: { kind: 'boolean', value: num !== 0 } }
    default:
      return null
  }
}

/** What a cell holds, as the fit rule reads it (FX3, docs/plans/fx3-picking-and-pointing.md 2.2). */
export function cellKind(cell: Cell): FormulaCellKind {
  switch (cell.kind) {
    case CELL_NUMBER:
      return 'number'
    case CELL_EMPTY:
      return 'empty'
    case CELL_FORMULA:
      return 'formula'
    case CELL_LINK:
      return 'link'
    case CELL_VALUE: {
      const kind = cell.value.kind
      return kind === 'date' || kind === 'boolean' || kind === 'number' || kind === 'empty' ? kind : 'text'
    }
  }
}

// What a row yields of itself, as a formula's keeper keeps it (FX2,
// docs/plans/fx2-formula-rows.md 2.3): its number, nothing, another value, a
// formula (whose result the keeper holds), or the node its one link names.
// What a row's text yields is `rowValue` in `@aleph/shared`, the one rule.

import { FORMULA_KIND, rowValue, type FormulaCellKind, type FormulaValue } from '@aleph/shared'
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

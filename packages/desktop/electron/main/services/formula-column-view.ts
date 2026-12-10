// A property read across a kept list's rows at once (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.13, step 7): what `FormulaWorld.across`
// gives the evaluator for `SUM([[#invoice]][Total])`. The column is read or
// worked out once for the whole list (`formula-kept.ts`); its numbers are
// summed straight from its typed arrays, so SUM, AVERAGE, COUNT, COUNTA, MIN
// and MAX make no value a row. A row that is no number, a formula row of the
// list (read by its id, as a row's own property is) or a row still stale
// sends the evaluator a row at a time, through `at`.

import type { FormulaColumn, FormulaNumbers, FormulaValue } from '@aleph/shared'
import { CELL_FORMULA, type Cell } from './formula-cells.js'
import type { FieldColumn, KeptList } from './formula-columns.js'

/** How a view's rows are read for the evaluator. */
export interface ColumnReader {
  /** A formula row of the list, read by its id. */
  byId(id: string): FormulaValue
  /** A row's cell as a formula reads it. */
  cell(got: { cell: Cell; formula?: string }): FormulaValue
  /** A row still stale: pending, or a cycle when the column is being worked out. */
  stale(): FormulaValue
}

/** A column of one value for every row: a definition gone gives each row `#REF!`. */
export function sameEverywhere(length: number, value: FormulaValue): FormulaColumn {
  return { length, at: () => value, numbers: () => (value.kind === 'empty' ? NO_NUMBERS : null) }
}

/** The numbers of a column of empty items: none. */
const NO_NUMBERS: FormulaNumbers = { count: 0, sum: 0, min: 0, max: 0 }

/** Items as a column, its numbers read a row at a time: a preview's. */
export function itemsColumn(items: readonly FormulaValue[]): FormulaColumn {
  return { length: items.length, at: (i) => items[i] ?? { kind: 'empty' }, numbers: () => null }
}

/** The rows before `upTo`, those of the formula's own node left out (the evaluator never reads its own row); null when none is. */
function rowsLeftOf(list: KeptList, upTo: number, self: string): Int32Array | null {
  const out: number[] = []
  for (const [i, id] of list.formulaAt) if (id === self && i < upTo && list.kinds[i] === CELL_FORMULA) out.push(i)
  if (out.length === 0) return null
  const skip = new Set(out)
  const rows = new Int32Array(upTo - skip.size)
  let j = 0
  for (let i = 0; i < upTo; i++) if (!skip.has(i)) rows[j++] = i
  return rows
}

/** A kept list's column of one property, rows `0` to `upTo` (ABOVE reads up to the formula's place). */
export class ColumnView implements FormulaColumn {
  readonly length: number
  private readonly rows: Int32Array | null
  /** Whether a formula row of the list stands in the rows read. */
  private readonly formulaRows: boolean

  constructor(
    private readonly list: KeptList,
    private readonly column: FieldColumn,
    private readonly upTo: number,
    self: string,
    private readonly reader: ColumnReader,
  ) {
    this.rows = rowsLeftOf(list, upTo, self)
    this.length = this.rows?.length ?? upTo
    let formulaRows = false
    for (const i of list.formulaAt.keys()) if (i < upTo && list.kinds[i] === CELL_FORMULA) formulaRows = true
    this.formulaRows = formulaRows
  }

  at(j: number): FormulaValue {
    const i = this.rows === null ? j : (this.rows[j] ?? 0)
    const formula = this.list.kinds[i] === CELL_FORMULA ? this.list.formulaAt.get(i) : undefined
    if (formula !== undefined) return this.reader.byId(formula)
    const got = this.column.cellAt(i)
    return got === null ? this.reader.stale() : this.reader.cell(got)
  }

  numbers(): FormulaNumbers | null {
    if (this.formulaRows) return null
    return this.column.numbersUpTo(this.upTo)
  }
}

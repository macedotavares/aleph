// What a function sees of its call (FX1): its arguments, each evaluated
// when the function asks, in the slot it asks for, so `IF` and `IFERROR`
// evaluate only what they use and read only what they evaluate.

import type { FormulaColumn, FormulaOptions, FormulaValue } from '../types/formula.js'

/** One value. `direct` when typed or computed in the formula; a link's value is not (a reference, as a cell's is). */
export interface Scalar {
  readonly kind: 'scalar'
  readonly v: FormulaValue
  readonly direct: boolean
  /** The node a link read it from, so an error can say a list stood where a number was taken. */
  readonly from?: string
}

/** A list's items, the formula's own node left out; a field read across a list's rows (FX4) keeps its column, whose numbers the aggregates read at once. */
interface List {
  readonly kind: 'list'
  readonly items: readonly FormulaValue[]
  readonly column?: FormulaColumn
}

export type Arg = Scalar | List

export interface FormulaCall {
  /** How many arguments were given. */
  readonly count: number
  /** Whether argument `i` was left empty or not given. */
  missing(i: number): boolean
  /** Argument `i` where one value is taken. */
  value(i: number): Scalar
  /** Argument `i` where a list is taken. */
  list(i: number): Arg
  /** Argument `i` where a value or a list is taken. */
  either(i: number): Arg
  /** Today; marks the evaluation as reading the clock. */
  today(): string
  readonly options: FormulaOptions
}

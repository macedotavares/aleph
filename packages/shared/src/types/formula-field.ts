// What the formula picker offers inside a property's brackets (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.15). Its own file: it names a
// property's type, and `formula.ts` stays clear of `block.ts`, which reads it.

import type { PrimitiveType } from './block.js'
import type { KeptFormula } from './formula.js'

/** A property the formula picker offers inside a field's brackets. */
export interface FormulaFieldCandidate {
  /** The definition's id, which the picked link names. */
  readonly id: string
  readonly name: string
  readonly type: PrimitiveType
  /** The value it holds on the node the brackets read, for THIS and a single node: shown faint beside it. */
  readonly value?: KeptFormula
}

/**
 * What the picker's call for a field's brackets answers (#1576): the
 * properties offered, and, where the brackets read a node above that isn't
 * there (`PARENT[` at the top), the words that say why, for the empty list.
 */
export interface FormulaFieldAnswer {
  readonly fields: readonly FormulaFieldCandidate[]
  readonly missing?: string
}

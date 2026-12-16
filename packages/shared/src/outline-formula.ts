// The gestures that make a formula row and unmake it (FX2,
// docs/plans/fx2-formula-rows.md, 2.5; docs/plans/formula-typed-name.md): the
// row's text and its kind change as one write, one undo step.

import { ZWSP_RE } from './org-code.js'
import { formulaStoredText } from './formula/stored.js'
import { typedFormula } from './formula/typed.js'
import { type ConfigPlace, configRowOf, type KeyEdit } from './outline-edits.js'
import { FORMULA_KIND, type BlockWithPlacement } from './types/block.js'
import type { FormulaOptions } from './types/formula.js'
import type { TextOp } from './types/outline-edit.js'

/**
 * `=` typed at the end of a plain row's text, alone or after a name
 * (`typedFormula`; backlog #1511), at the key: the row becomes a formula, its
 * kind and its stored text written as one op. The `=` is typing: the op's
 * `before` is the text as typed, so undo leaves the row plain with its `=`.
 * Null when the text makes no formula, or the row has a kind, is a task, has
 * no facts, has a view, or is a configuration row: the gesture then goes the
 * main process's way. Where it may be made (a row's gesture, not a page's
 * title; a name never in a Properties value) is the caller's.
 */
export function formulaEdit(row: BlockWithPlacement, typed: string, options: FormulaOptions, at: number, place?: ConfigPlace): KeyEdit | null {
  // The first `=` is the formula's own (`splitFormula`): what stands before it, and it, must be `=` alone or a name and `=`; the rest of the text is the formula's body, typed before or after.
  if (typedFormula(typed.slice(0, typed.indexOf('=') + 1)) === null) return null
  if ((row.block.kind ?? null) !== null || row.block.task !== undefined) return null
  if (row.facts === undefined || row.view !== undefined) return null
  if (place !== undefined && configRowOf(row, place) !== null) return null
  const op: TextOp = {
    kind: 'text',
    blockId: row.block.id,
    content: formulaStoredText(typed, options),
    before: typed,
    at,
    rowKind: { before: null, after: FORMULA_KIND },
  }
  return { edit: { ops: [op] }, lists: new Map() }
}

/**
 * Backspace in a formula whose text is a name and `=`, or `=` alone, the caret
 * after the `=`: the row is plain again, its text as it stood before the `=`
 * was typed (`Rate=` gives `Rate`, `Isto =` gives `Isto `). Null for any other row.
 */
export function unformulaEdit(row: BlockWithPlacement, shown: string, options: FormulaOptions, at: number): KeyEdit | null {
  if (row.block.kind !== FORMULA_KIND || row.facts === undefined || typedFormula(shown) === null) return null
  const op: TextOp = {
    kind: 'text',
    blockId: row.block.id,
    content: shown.replace(ZWSP_RE, '').slice(0, -1),
    before: formulaStoredText(shown, options),
    at,
    rowKind: { before: FORMULA_KIND, after: null },
  }
  return { edit: { ops: [op] }, lists: new Map() }
}

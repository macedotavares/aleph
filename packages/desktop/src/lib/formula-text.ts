// A formula row's text in its editor (FX2, docs/plans/fx2-formula-rows.md 2.1,
// 2.5): shown at the workspace's marks with no escapes, and saved in the one
// form the index and the file keep, by the function the main process runs.

import { formulaOptionsOfNumbers, formulaShownText, formulaStoredText, type FormulaOptions } from '@aleph/shared'
import { workspaceSettings } from './workspace-settings.js'

/** The workspace's formula options: its numbers settings (a point and `,` until an open records them). */
export function workspaceFormulaOptions(): FormulaOptions {
  return formulaOptionsOfNumbers(workspaceSettings().numbers)
}

/** A stored formula as its editor shows it. */
export function shownFormula(stored: string): string {
  return formulaShownText(stored, workspaceFormulaOptions())
}

/** A formula typed in its editor, in the form the index keeps. */
export function keptFormula(typed: string): string {
  return formulaStoredText(typed, workspaceFormulaOptions())
}

/**
 * Whether `=` typed alone makes the row a formula (FX2 2.5; FX4,
 * docs/plans/fx4-formulas-in-fields.md 2.5 and 2.7): a plain row of the tree
 * that code could be made of too, except one right under a definition, whose
 * formula Set by · Formula alone makes; or a plain value of a property that
 * takes formulas. Never a task.
 */
export function equalsMakesFormula(row: {
  /** A plain row in the tree, with no box, that ``` could make a code block. */
  plainTreeRow: boolean
  /** Its parent is a property definition. */
  underDefinition: boolean
  /** A value of a property whose values can be formulas (`Decoration.formulaValue`). */
  formulaValue: boolean
  kind: string | null
  isTask: boolean
}): boolean {
  if (row.isTask) return false
  return (row.plainTreeRow && !row.underDefinition) || (row.formulaValue && row.kind === null)
}

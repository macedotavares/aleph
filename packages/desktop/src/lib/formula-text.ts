// A formula row's text in its editor (FX2, docs/plans/fx2-formula-rows.md 2.1,
// 2.5): shown at the workspace's marks with no escapes, and saved in the one
// form the index and the file keep, by the function the main process runs.

import { formulaOptionsFor, formulaShownText, formulaStoredText, type FormulaOptions } from '@aleph/shared'

/** The workspace's formula options: a point and `,` until the numbers settings record its marks (FX2 step 8). */
function workspaceFormulaOptions(): FormulaOptions {
  return formulaOptionsFor('.')
}

/** A stored formula as its editor shows it. */
export function shownFormula(stored: string): string {
  return formulaShownText(stored, workspaceFormulaOptions())
}

/** A formula typed in its editor, in the form the index keeps. */
export function keptFormula(typed: string): string {
  return formulaStoredText(typed, workspaceFormulaOptions())
}

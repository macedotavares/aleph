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

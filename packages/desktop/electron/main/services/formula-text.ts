// A formula row's text as the index keeps it (FX2, docs/plans/fx2-formula-rows.md
// 2.1, 2.5): one stored form whoever writes it (typing, a gesture, the MCP, a
// paste), so the file, the index and every device hold the same text.

import { formulaOptionsOfNumbers, formulaStoredText, type FormulaOptions } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { numbersFromIndex } from '../workspace-settings.js'

/** The workspace's formula options: its numbers settings, as the index records them (a point and `,` until an open records them). */
function workspaceFormulaOptions(db: Database): FormulaOptions {
  return formulaOptionsOfNumbers(numbersFromIndex(db))
}

/** `typed`, a formula's text at the workspace's marks, in the form the index and the file keep. */
export function storedFormulaText(db: Database, typed: string): string {
  return formulaStoredText(typed, workspaceFormulaOptions(db))
}

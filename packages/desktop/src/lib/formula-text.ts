// A formula row's text in its editor (FX2, docs/plans/fx2-formula-rows.md 2.1,
// 2.5): shown at the workspace's marks with no escapes, and saved in the one
// form the index and the file keep, by the function the main process runs.

import {
  formulaOptionsOfNumbers,
  formulaShownText,
  formulaStoredText,
  shownInlineBody as shownBodyAt,
  storedInlineBody,
  typedFormula,
  type FormulaOptions,
} from '@aleph/shared'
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

/** A formula in a sentence's body as its chip shows it (FX5 2.20): at the workspace's marks, no escape. */
export function shownInlineBody(stored: string): string {
  return shownBodyAt(stored, workspaceFormulaOptions())
}

/** A body typed in a sentence's chip, in the form the file keeps (FX5 2.1). */
export function keptInlineBody(shown: string): string {
  return storedInlineBody(shown, workspaceFormulaOptions())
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

/** Whether a name typed before `=` makes the row a formula (backlog #1511): a plain row of the tree, never a task, nor one right under a definition, nor a property's value. */
export function nameMakesFormula(row: { plainTreeRow: boolean; underDefinition: boolean; isTask: boolean }): boolean {
  return !row.isTask && row.plainTreeRow && !row.underDefinition
}

/**
 * The text a key event made a formula of (FX2 2.5; backlog #1511), or null: a
 * typed `=` (no paste, no composition) that is the first in the text: what
 * stands before it, and it, are `=` alone or, where `names`, a name and `=`
 * (`typedFormula`), and what follows the caret is the formula's body, so a
 * line gone back to gets its `=` as one typed at the end does. No link, chip
 * or markup in the text (its canonical form is what is shown).
 */
export function formulaTypedBy(
  input: { inputType: string; data: string | null; isComposing: boolean },
  row: { visible: string; caret: number; canonical: () => string },
  names: boolean,
): string | null {
  if (input.inputType !== 'insertText' || input.data !== '=' || input.isComposing) return null
  // The `=` just typed is the first one, at the caret: a line gone back to, with its value already after the caret, converts as one typed at the end does.
  const typed = typedFormula(row.visible.slice(0, row.caret))
  if (typed === null || (typed.name !== null && !names)) return null
  return row.canonical() === row.visible ? row.visible : null
}

/** Whether Backspace unmakes a formula (FX2 2.5; backlog #1511): its text a name and `=`, or `=` alone, no markup, the caret after the `=`. */
export function unmakesFormula(canonical: string, visible: string, caret: number): boolean {
  return canonical === visible && caret === canonical.length && typedFormula(canonical) !== null
}

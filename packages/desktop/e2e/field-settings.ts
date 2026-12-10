// A field's settings rows, as the specs read them (EB8). The whole list of a
// Free field is held in one place, so a setting added or renamed is one edit;
// a spec that checks only what its gesture reaches names those rows alone.

import type { Page } from 'playwright'

/**
 * The settings rows of a Free field, in order, for a field that a task is
 * `partOf`: its other side's two rows show between Multi and Values
 * (docs/plans/one-field-type-for-writing.md, section 1 and decision 9). Set
 * by shows on every type since FX4 (docs/plans/fx4-formulas-in-fields.md 2.5).
 */
export function freeFieldSettings(partOf: string): string[] {
  return ['Type', 'Set by', 'Multi', 'Listed on the value as', `A task is part of its ${partOf}`, 'Values', 'Suggest saved', 'Fill from the parent', 'Default']
}

/** The label of every settings row on screen, in order, with its whitespace folded (a narrow cell wraps the part-of line). */
export async function settingsRowLabels(page: Page): Promise<string[]> {
  return (await page.locator('.settings-row-label').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim())
}

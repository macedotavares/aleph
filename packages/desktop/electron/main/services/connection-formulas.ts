// Formulas as an app reads them through the connection (FX2 2.11, FX4
// docs/plans/fx4-formulas-in-fields.md 2.16): a formula node's result, a
// property's value worked out by its formula, a value that is a formula, and a
// property's formula as text. A result reads as Aleph shows it at rest; an
// error as its token and words; a value still being worked out says so. The
// keeper answers them all and keeps nothing for an app's read.

import { formulaOptionsOfNumbers, formulaShown, formulaShownText, type KeptFormula } from '@aleph/shared'
import type { Ctx } from './context.js'
import { firstFormulaChild } from './field-formula.js'
import { fieldValueForConnection } from './formula-fields.js'
import { numbersFromIndex } from '../workspace-settings.js'

/** A formula node's result as an app reads it: its value as Aleph shows it, its error with the token and words Aleph shows, or that it is still being worked out. Nothing for any other node. */
export function formulaOf(ctx: Ctx, id: string): Record<string, unknown> {
  const keeper = ctx.formulas
  if (keeper?.isFormula(id) !== true) return {}
  const shown = keeper.snapshotOf([id]).get(id)
  if (shown === undefined) return { calculating: true }
  if (shown.error !== undefined) return { error: shown.error }
  return { value: shown.value }
}

/** A value that is a formula, as read_node lists it among a property's values: its result as text, else its error or that it is being worked out; undefined for a value that is no formula. */
export function formulaValueForApp(ctx: Ctx, valueBlock: string): unknown {
  const read = formulaOf(ctx, valueBlock)
  if (!('value' in read || 'error' in read || 'calculating' in read)) return undefined
  return 'value' in read ? read['value'] : read
}

/** A property set by a formula, on `holder`, as read_node lists its values: none when empty, else its value as text, its error, or that it is being worked out. */
export function computedForApp(ctx: Ctx, holder: string, def: string): unknown[] {
  const kept: KeptFormula | null = fieldValueForConnection(ctx, holder, def)
  if (kept === null) return []
  if ('pending' in kept) return [{ calculating: true }]
  const shown = formulaShown(kept.value, { decimalMark: ctx.formulas?.decimalMark() ?? '.' })
  if (shown.error !== undefined) return [{ error: { token: shown.error.code, words: shown.error.words } }]
  return shown.text === '' ? [] : [shown.text]
}

/** A property's formula as tags_and_properties names it, in the workspace's marks; null for a definition with none. */
export function propertyFormulaText(ctx: Ctx, def: string): string | null {
  const row = firstFormulaChild(ctx.db, def)
  if (row === null) return null
  const content = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row) as string | undefined
  return content === undefined ? null : formulaShownText(content, formulaOptionsOfNumbers(numbersFromIndex(ctx.db)))
}

/** set_property's and clear_property's refusal for a property set by a formula. */
export const setByFormulaWords = (property: string): string =>
  `${property} is set by a formula, so it can’t be written. The person changes its formula in Aleph.`

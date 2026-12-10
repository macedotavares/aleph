// What Show on a list draws for a formula's values (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.16): a property set by a formula
// shows the value worked out for each row, and a value that is a formula its
// result, each as a row shows it at rest, an error by its token, `…` while it
// is worked out. A computed value's cell is kept from its first read, so a
// change to what it reads names the row's key in the change set and the row
// on screen is read again with its values (2.14). With no keeper, a computed
// property shows nothing and a formula value `…`.

import { formulaCellKey, keptShownText } from '@aleph/shared'
import type { Ctx } from './context.js'

/** Each row's value of `def`, a property set by a formula, worked out and kept; a row without the property, or with an empty value, left out. */
export function computedShown(ctx: Ctx, def: string, rowIds: readonly string[]): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const formulas = ctx.formulas
  if (formulas === undefined || rowIds.length === 0) return out
  const keys = rowIds.map((id) => formulaCellKey(id, def))
  const kept = formulas.valuesOf(ctx, keys)
  const options = { decimalMark: formulas.decimalMark() }
  rowIds.forEach((id, i) => {
    const value = kept[keys[i] ?? '']
    const text = value === undefined ? '' : keptShownText(value, options)
    if (text.trim() !== '') out.set(id, [text])
  })
  return out
}

/** A formula value's result as Show draws it; `…` while the keeper works it out, or with no keeper. */
export function formulaValueShown(ctx: Ctx, valueBlock: string): string {
  const formulas = ctx.formulas
  const kept = formulas?.fact(valueBlock)
  return formulas === undefined || kept === undefined ? '…' : keptShownText(kept, { decimalMark: formulas.decimalMark() })
}

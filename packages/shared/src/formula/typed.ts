// What a `=` typed at the end of a plain row's text makes a formula of
// (docs/plans/fx2-formula-rows.md 2.5; docs/plans/formula-typed-name.md):
// the `=` alone, or a name right before it, as in `Rent=` or `Monthly rent =`.
// A name is words of letters and digits, the first starting with a letter, a
// space between two, an apostrophe or a hyphen inside one. Any other character
// before the `=` leaves the line text: `2+2=`, `Note: x=`, `tax_rate=`, a link.
// And which rows take it. The window asks at the key, and the main process
// asks for a text an app writes through a connection (backlog #2282).
import { ZWSP_RE } from '../org-code.js'
import { present } from '../present'

const FIRST = String.raw`\p{L}[\p{L}\p{M}\p{N}]*(?:['’-]\p{L}[\p{L}\p{M}\p{N}]*)*`
const LATER = String.raw`[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’-]\p{L}[\p{L}\p{M}\p{N}]*)*`
const NAMED = new RegExp(String.raw`^(${FIRST}(?:\p{Zs}+${LATER})*)\p{Zs}*=$`, 'u')

/** The formula a row's text makes as its last character, `=`, is typed: `{ name: null }` for `=` alone, the name before it, or null when the text stays text. */
export function typedFormula(text: string): { readonly name: string | null } | null {
  const t = text.replace(ZWSP_RE, '')
  if (t === '=') return { name: null }
  const m = NAMED.exec(t)
  return m === null ? null : { name: present(m[1]) }
}

/**
 * The formula a whole text makes when it is typed from its first character to
 * its last: its first `=` is the one that makes it, and what follows is the
 * formula's body. Null when the text stays text.
 */
export function typedWhole(text: string): { readonly name: string | null } | null {
  return typedFormula(text.slice(0, text.indexOf('=') + 1))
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
  /** A value of a property whose values can be formulas (`takesFormula`). */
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

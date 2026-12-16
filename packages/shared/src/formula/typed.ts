// What a `=` typed at the end of a plain row's text makes a formula of
// (docs/plans/fx2-formula-rows.md 2.5; docs/plans/formula-typed-name.md):
// the `=` alone, or a name right before it, as in `Rent=` or `Monthly rent =`.
// A name is words of letters and digits, the first starting with a letter, a
// space between two, an apostrophe or a hyphen inside one. Any other character
// before the `=` leaves the line text: `2+2=`, `Note: x=`, `tax_rate=`, a link.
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

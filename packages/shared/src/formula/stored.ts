// A formula row's text as Aleph stores it, and as it is shown and edited
// (FX2, docs/plans/fx2-formula-rows.md 2.1). The stored form is one, whatever
// the workspace's marks: names in capitals, `;` between arguments, a point
// in numbers, and Org's escape, so the file, the index and every device hold
// the same text and Emacs reads it as text. The shown form has the
// workspace's marks and no escape. Saving turns the one into the other, in
// the window and in the main process alike.
//
// The escape: Org reads markup by its rule (`org-code.ts`) with a link read
// as plain characters, so `=IF([[id:a][Status]]="done";1;0)` is verbatim from
// its first `=` to the one after the link, which can't then be followed. A
// zero-width space right after a marker where a span would open stops it
// opening, as it does in Emacs. The lexer reads one as a space, and as
// nothing inside a string, and a name drops it: an escape changes no value.

import { linkSpans } from '../link-spans.js'
import { orgSpanAt, ZWSP } from '../org-code.js'
import type { FormulaOptions } from '../types/formula.js'
import { canonicalFormula, displayFormula } from './canonical.js'

/** Org's markers, code's and emphasis's, each of which opens a span by the one rule. */
const MARKERS = new Set(['=', '~', '*', '/', '+', '_'])

/** Where in `text` a span opens first, a marker outside every link; -1 when none does. */
function firstOpening(text: string): number {
  // A span that would open inside a link's label stays inside it: Org
  // reads the link first. One opening before a link can swallow it.
  let at = 0
  for (const [start, end] of [...linkSpans(text), [text.length, text.length] as const]) {
    for (let i = at; i < start; i++) {
      if (MARKERS.has(text.charAt(i)) && orgSpanAt(text, i, text.length) !== null) return i
    }
    at = end
  }
  return -1
}

/**
 * `text` with a zero-width space after each marker where Org would open a
 * span, until it opens none. A space can let the marker after it open, so
 * the search runs again after each one.
 */
export function escapeFormulaMarkup(text: string): string {
  let out = text
  for (let guard = text.length; guard >= 0; guard--) {
    const at = firstOpening(out)
    if (at < 0) return out
    out = out.slice(0, at + 1) + ZWSP + out.slice(at + 1)
  }
  return out
}

/** `text` without the zero-width spaces outside its links; a link's label keeps the ones its escape needs. */
export function withoutEscapes(text: string): string {
  if (!text.includes(ZWSP)) return text
  let out = ''
  let at = 0
  for (const [start, end] of linkSpans(text)) {
    out += text.slice(at, start).replaceAll(ZWSP, '') + text.slice(start, end)
    at = end
  }
  return out + text.slice(at).replaceAll(ZWSP, '')
}

/** The text Aleph stores for a formula typed at the workspace's marks. */
export function formulaStoredText(typed: string, options: FormulaOptions): string {
  return escapeFormulaMarkup(canonicalFormula(withoutEscapes(typed), options))
}

/** The text shown and edited for a stored formula: the workspace's marks, no escapes. */
export function formulaShownText(stored: string, options: FormulaOptions): string {
  return withoutEscapes(displayFormula(stored, options))
}

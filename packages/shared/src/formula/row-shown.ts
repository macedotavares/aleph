// What a formula row shows at rest (FX2, docs/plans/fx2-formula-rows.md 2.6,
// 2.10): its name, when it has one, and its result as `formulaShown` draws it,
// with an error's words naming what they name. The Mac's row and the phone's
// snapshot read it, so the two say the same.

import { FORMULA_KIND } from '../types/block.js'
import type { FormulaOptions, FormulaResult } from '../types/formula.js'
import { contentToPlainText, labelOf } from '../row-text.js'
import { FILE_FORMULA_OPTIONS } from './canonical.js'
import { parseFormula } from './parse.js'
import { formulaShown, type FormulaShown } from './shown.js'
import { formulaShownText } from './stored.js'
import { titleReadProblem } from './tree.js'
import { errorDetail, type ErrorDetail } from './words.js'

/** A formula row at rest: its name as plain text (null when it has none), and its result. */
export interface FormulaRowShown {
  readonly name: string | null
  readonly shown: FormulaShown
}

/** What the formula row whose stored text is `stored` shows at rest, its result `value` (one value, or a list in words), in the workspace's marks. `known` names what the formula's text doesn't, for an error's words. */
export function formulaRowShown(stored: string, value: FormulaResult, options: FormulaOptions, known?: ErrorDetail): FormulaRowShown {
  const named = (parseFormula(stored, FILE_FORMULA_OPTIONS)?.name ?? null) !== null
  const shownText = formulaShownText(stored, options)
  return {
    name: named ? labelOf(stored, FORMULA_KIND, contentToPlainText) : null,
    shown: formulaShown(value, options, { ...errorDetail(shownText, parseFormula(shownText, options)), ...known }),
  }
}

/**
 * Whether a tag's text formula row, kept with the gate's reason `title`,
 * reads nothing beyond the row it builds (backlog #1748): neither the keeper
 * (`read`) nor the parse found such a read. It builds each row's text, so it
 * shows its formula at rest and what it builds while edited, as a formula
 * that works; one that reads further shows its error and words.
 */
export function titleRowBuilds(stored: string, value: FormulaResult): boolean {
  if (value.kind !== 'error' || value.why !== 'title' || value.read !== undefined) return false
  const body = parseFormula(stored, FILE_FORMULA_OPTIONS)?.body
  return body == null || titleReadProblem(body) === null
}

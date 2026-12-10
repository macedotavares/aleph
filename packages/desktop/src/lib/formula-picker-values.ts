// What a row of the formula picker shows at its end (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.5, design-system D150): a node's
// value, a list's count and, once highlighted and worked out, its sum. Every
// number follows the workspace's marks, as a formula's result does: the sum
// in its decimal mark, the count grouped in threes as the result is
// (`groupedNumber`), so a comma workspace reads "1 200 nodes · 43,55".

import { formulaShown, groupedNumber, type FormulaOptions, type FormulaPreview, type KeptFormula } from '@aleph/shared'
import type { FormulaAssistPicker } from './formula-assist.js'
import { amount } from './status-words.js'

type Row = FormulaAssistPicker['rows'][number]

/** What a pending value says to a screen reader, as a formula's own does (FX2). */
const PENDING_NAME = 'Calculating…'

/** A value as the picker shows it: its text at the workspace's marks, `…` while pending. */
function valueText(kept: KeptFormula, options: FormulaOptions): string {
  return 'pending' in kept ? '…' : formulaShown(kept.value, options).text
}

/** A list's sum once worked out, for its row's value; none when it is too long to work out here. */
function sumText(preview: FormulaPreview | undefined, options: FormulaOptions): string | null {
  if (preview === undefined || 'tooLong' in preview) return null
  return valueText(preview, options)
}

/** What a row shows at its end (2.5's table), and what a screen reader says for it when pending. */
export function pickerRowValue(row: Row, preview: FormulaPreview | undefined, options: FormulaOptions): { text?: string; name?: string } {
  if (row.kind === 'function') return {}
  const sum = sumText(preview, options)
  if (row.kind === 'word') return sum === null ? {} : { text: sum }
  const c = row.candidate
  if (c.value !== undefined) return { text: valueText(c.value, options), ...('pending' in c.value ? { name: PENDING_NAME } : {}) }
  if (c.rows === undefined) return {}
  const count = amount(c.rows, 'nodes', (n) => groupedNumber(n, options.decimalMark))
  return { text: sum === null ? count : `${count} · ${sum}` }
}

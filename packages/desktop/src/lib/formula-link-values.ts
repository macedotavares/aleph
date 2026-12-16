// Each link's value, faint after it, while the caret is in a formula (FX2,
// docs/plans/fx2-formula-rows.md 2.6; FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.24): drawn by CSS from `data-formula-value` (outliner.css), so nothing
// enters the text, and none where it repeats the link's label
// (`linkValueText`). A formula row's editor and a sentence's open formula
// show them by this one rule.

import { formulaOptionsOfNumbers, type KeptFormula } from '@aleph/shared'
import { readFormulaValues } from './formula-ipc.js'
import { linkValueText } from './formula-picker-values.js'
import { workspaceSettings } from './workspace-settings.js'

/** How long the typing pauses before the links' values are read again, as the text saves. */
export const LINKS_PAUSE_MS = 300

/** A link in a formula, by the node it names. */
const LINK = '.inline-link[data-link-id]'

/** Whether `link` opens a property's brackets in `formula`: the text before it ends in `[` or `[@`, or a reference's chip holds it (backlog #1562, D11). */
function inFieldBrackets(formula: HTMLElement, link: HTMLElement): boolean {
  if (link.closest('.formula-field') !== null) return true
  const before = document.createRange()
  before.setStart(formula, 0)
  before.setEndBefore(link)
  return /\[@?\s*$/u.test(before.toString().replace(/\u200B/gu, ''))
}

/**
 * The values of the links in `formula` (a formula row's editor, an open
 * chip's body), read now and again at each `typed` once the typing has paused
 * for `LINKS_PAUSE_MS`; `stop` takes them away. With `newLinksOnly`, a pause
 * reads again only when a link names a node not read yet, and otherwise
 * draws the values it holds. A property's link in its brackets (`[@Price]`,
 * `Invoices[Total]`) names a property and holds no value of its own: it shows
 * its name alone (FX4, docs/plans/fx4-formulas-in-fields.md 2.15).
 */
export function linkValues(formula: HTMLElement, { newLinksOnly = false } = {}): { typed: () => void; stop: () => void } {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let held: Record<string, KeptFormula | undefined> = {}
  const all = () => [...formula.querySelectorAll<HTMLElement>(LINK)]
  const draw = (read: Record<string, KeptFormula | undefined>) => {
    const options = formulaOptionsOfNumbers(workspaceSettings().numbers)
    for (const link of all()) {
      const text = inFieldBrackets(formula, link) ? null : linkValueText(read[link.dataset['linkId'] ?? ''], link.textContent, options)
      if (text === null) link.removeAttribute('data-formula-value')
      else link.setAttribute('data-formula-value', text)
    }
  }
  const ask = () => {
    const ids = [
      ...new Set(
        all()
          .filter((link) => !inFieldBrackets(formula, link))
          .map((link) => link.dataset['linkId'] ?? ''),
      ),
    ].filter((id) => id !== '')
    if (newLinksOnly && ids.every((id) => id in held)) {
      draw(held)
      return
    }
    if (ids.length === 0) {
      draw({})
      return
    }
    readFormulaValues(ids)
      .then((read) => {
        if (stopped) return
        held = { ...held, ...Object.fromEntries(ids.map((id) => [id, read[id]])) }
        draw(held)
      })
      .catch(() => {
        // why: the links show no value until the next pause reads them.
      })
  }
  ask()
  return {
    typed: () => {
      clearTimeout(timer)
      timer = setTimeout(ask, LINKS_PAUSE_MS)
    },
    stop: () => {
      stopped = true
      clearTimeout(timer)
      for (const link of all()) link.removeAttribute('data-formula-value')
    },
  }
}

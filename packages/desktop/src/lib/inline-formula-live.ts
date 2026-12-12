// A formula in a sentence while it is open (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.16 and 2.24): its result worked out by `formula_preview`, the row as THIS
// and its `inline` flag on (a link to the row itself reads its text), as the
// caret arrives and once the typing pauses for `LINKS_PAUSE_MS`; painted on
// the chip (`…` while what is typed can't be read yet, as a formula row's result), which draws it `→ value` after its closing mark (outliner.css).
// No cell is made until the chip closes. Each link in its body shows its
// value faint after it, read as it opens and again only for a node not read
// yet, so a key typed adds no call beyond the row's save and the one preview.

import { inlineCellKey, type KeptFormula } from '@aleph/shared'
import { formulaPreview } from './formula-ipc.js'
import { linkValues, LINKS_PAUSE_MS } from './formula-link-values.js'
import { paintChip, readFormulaChip } from './inline-formula-dom.js'
import { INSERT_EVENT } from './insert-link.js'

/** The call the live result makes; tests give their own. */
export interface LiveFormulaCalls {
  readonly preview: typeof formulaPreview
}

const CALLS: LiveFormulaCalls = { preview: formulaPreview }

/** A preview of a formula that doesn't parse yet. */
function halfTyped(preview: KeptFormula): boolean {
  return 'value' in preview && preview.value.kind === 'error' && preview.value.why === 'parse'
}

/**
 * Keep `chip`, open in `host` (the row's editor), showing its live result and
 * its links' values: at once, and after each pause in the typing or a pick
 * put in. Returns the function that stops, as the chip closes.
 */
export function liveFormula(host: HTMLElement, chip: HTMLElement, blockId: string, calls: LiveFormulaCalls = CALLS): () => void {
  const body = chip.querySelector<HTMLElement>(':scope > .formula-body')
  let stopped = false
  let asked = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const links = body === null ? null : linkValues(body, { newLinksOnly: true })
  /** `typing`: asked at a pause in the typing; false as the chip opens, when its error is what a press came to read. */
  const ask = (typing: boolean) => {
    const sequence = ++asked
    const read = readFormulaChip(chip, [])
    // Nothing typed, or a formula that no longer reads as one (a string left open): no result.
    if (read === null || read.body.trim() === '') {
      paintChip(chip, null, undefined)
      return
    }
    calls
      .preview({ self: blockId, body: read.body, inline: true })
      .then((preview) => {
        if (stopped || sequence !== asked) return
        // A result too long to work out here shows as pending, as a formula row's does. So does
        // a formula that can't be read yet while it is typed: an error at each pause of a
        // half-typed one (`[@`, `SUM(`) tells nothing, so `→ …` waits for it (FX2 2.6,
        // backlog #1575). Opened by a press, the chip shows its error and its words.
        const waits = 'tooLong' in preview || (typing && halfTyped(preview))
        paintChip(chip, inlineCellKey(blockId, read.body), waits ? undefined : preview)
      })
      .catch(() => {
        // why: the chip keeps the result it shows until the next pause asks again.
      })
  }
  const typed = (e: Event) => {
    if (!(e.target instanceof Node) || !host.contains(e.target)) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      ask(true)
    }, LINKS_PAUSE_MS)
    links?.typed()
  }
  ask(false)
  host.addEventListener('input', typed)
  host.addEventListener(INSERT_EVENT, typed)
  return () => {
    stopped = true
    clearTimeout(timer)
    host.removeEventListener('input', typed)
    host.removeEventListener(INSERT_EVENT, typed)
    links?.stop()
  }
}

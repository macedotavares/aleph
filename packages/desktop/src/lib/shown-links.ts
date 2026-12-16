// A link's pill to a row whose text holds a formula in its sentence draws
// the row's text with the formula's value (backlog #1641, `shownText`). The
// pill keeps its label as its text, which the editor writes, counts the
// caret's offsets by, and auto-rename keeps in step with the node's name:
// the label goes into a span of its own, hidden, and CSS draws
// `data-shown` in its place (outliner.css), as a closed formula's chip
// draws its value. A pill inside a formula (a formula row, an open chip)
// shows its label as written there.

import { setAttr } from './inline-formula-dom.js'
import { shownText } from './shown-text.js'

type Subscribe = (topic: string, callback: () => void) => () => void

const PILL = '.inline-link[data-link-id]'
const SHOWN_LABEL_CLASS = 'inline-link-label'

/** The pill's label in its own span, once. */
function wrap(pill: HTMLElement): void {
  const only = pill.firstChild
  if (pill.childNodes.length === 1 && only instanceof HTMLElement && only.classList.contains(SHOWN_LABEL_CLASS)) return
  const label = document.createElement('span')
  label.className = SHOWN_LABEL_CLASS
  label.append(...Array.from(pill.childNodes))
  pill.append(label)
}

/** The pill's label back as its own text. */
function unwrap(pill: HTMLElement): void {
  for (const label of pill.querySelectorAll<HTMLElement>(`:scope > .${SHOWN_LABEL_CLASS}`)) label.replaceWith(...Array.from(label.childNodes))
}

/** Paint each pill in `el` whose label holds `{=` with what its node shows; take the paint off one that shows its label. */
export function paintShownLinks(el: HTMLElement, subscribe: Subscribe): void {
  for (const pill of el.querySelectorAll<HTMLElement>(PILL)) {
    const label = pill.textContent
    const id = pill.dataset['linkId'] ?? ''
    const inFormula = pill.closest('.inline-formula, .is-formula') !== null
    const shown = label.includes('{=') && !inFormula ? shownText(id, label, subscribe) : label
    if (shown === label) {
      if (pill.hasAttribute('data-shown')) {
        setAttr(pill, 'data-shown', null)
        setAttr(pill, 'aria-label', null)
        unwrap(pill)
      }
      continue
    }
    setAttr(pill, 'data-shown', shown)
    setAttr(pill, 'aria-label', shown)
    wrap(pill)
  }
}

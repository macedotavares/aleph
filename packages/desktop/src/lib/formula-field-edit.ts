// A formula's references to properties kept as chips while it is edited
// (backlog #1562, docs/plans/formula-field-chips.md D6 to D8): after each
// input and each insert, a scope whose chips no longer match its text is
// drawn again from that text, the caret put back; and the keys beside a chip
// take it whole. A scope is a formula row's editor, a formula's page title,
// or the body of a sentence's open formula.

import { splitFormula } from '@aleph/shared'
import { appendBodyPiece, chipBesideCursor, getCursorOffset, serializeEditorDOM, setCursorAt, setCursorBesideChip, setEditorContent } from './editor-dom.js'
import { fieldChipSignatures, fieldRefTexts, holdsFormulaText, FIELD_CHIP_CLASS } from './formula-field-dom.js'
import { isClosedFieldChip, openFieldChipKeyDown, settleOpenFieldChip } from './formula-field-open.js'
import { appendBodyText, FORMULA_CHIP_CLASS } from './inline-formula-dom.js'
import { insertInto } from './insert-link.js'

const ZWSP = '\u200B'
const ZWSP_RE = /\u200B/gu
const OPEN_BODY = `.${FORMULA_CHIP_CLASS}.is-open > .formula-body`
const VALUED_LINK = '.inline-link[data-link-id][data-formula-value]'

/** The characters before the caret in `scope`, zero-width spaces left out; null when the caret is elsewhere. */
function caretCount(scope: HTMLElement): number | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!scope.contains(range.startContainer)) return null
  const before = document.createRange()
  before.selectNodeContents(scope)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().replace(ZWSP_RE, '').length
}

/** The offset in `scope`'s text after `count` characters that are no zero-width space, past any that stand there. */
function offsetAfter(scope: HTMLElement, count: number): number {
  const text = scope.textContent
  let seen = 0
  let i = 0
  for (; i < text.length && seen < count; i++) if (text[i] !== ZWSP) seen++
  while (text[i] === ZWSP) i++
  return i
}

/** Draw `scope` again from its text when its chips no longer match it. */
function repairScope(scope: HTMLElement, row: boolean): void {
  // A chip opened in place whose reference a pick or a key changed closes first (backlog #1640).
  settleOpenFieldChip(scope)
  const text = serializeEditorDOM(scope).replace(ZWSP_RE, '')
  const from = row ? (splitFormula(text)?.bodyFrom ?? text.length) : 0
  const wanted = fieldRefTexts(text, from)
  const held = fieldChipSignatures(scope)
  if (wanted.length === held.length && wanted.every((w, i) => w === held[i])) return
  const caret = caretCount(scope)
  // A link's faint value (FX2 2.6) is drawn from an attribute: kept across the draw.
  const values = new Map(Array.from(scope.querySelectorAll<HTMLElement>(VALUED_LINK), (pill) => [pill.dataset['linkId'], pill.dataset['formulaValue']]))
  if (row) setEditorContent(scope, text)
  else {
    scope.replaceChildren()
    appendBodyText(scope, text, appendBodyPiece)
  }
  for (const pill of scope.querySelectorAll<HTMLElement>('.inline-link[data-link-id]')) {
    const value = values.get(pill.dataset['linkId'])
    if (value !== undefined && pill.closest(`.${FIELD_CHIP_CLASS}`) === null) pill.dataset['formulaValue'] = value
  }
  if (caret !== null) setCursorAt(scope, offsetAfter(scope, caret))
}

/**
 * Keep each reference to a property in `el` one chip (D8): a reference just
 * completed by a key or a pick becomes its chip, and one broken by an edit
 * goes back to text and links. A scope whose chips match its text is left
 * as it is.
 */
export function repairFieldChips(el: HTMLElement): void {
  if (holdsFormulaText(el)) {
    repairScope(el, true)
    return
  }
  for (const body of el.querySelectorAll<HTMLElement>(OPEN_BODY)) repairScope(body, false)
}

/** The keys a keydown carries. */
interface Keys {
  key: string
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  ctrlKey: boolean
  preventDefault: () => void
  nativeEvent?: { isComposing: boolean }
}

const SIDES: Readonly<Record<string, 'left' | 'right'>> = { ArrowLeft: 'left', Backspace: 'left', ArrowRight: 'right', Delete: 'right' }

/** The scope the caret stands in: `el` when it holds a formula's text, or the open sentence formula's body holding the caret. */
function scopeAtCaret(el: HTMLElement): HTMLElement | null {
  if (holdsFormulaText(el)) return el
  const node = window.getSelection()?.anchorNode ?? null
  const at = node instanceof Element ? node : (node?.parentElement ?? null)
  const body = at?.closest<HTMLElement>(OPEN_BODY) ?? null
  return body !== null && el.contains(body) ? body : null
}

/**
 * The keys beside a reference's chip (D6, D7), before the row's own: ← and →
 * cross it in one press, Backspace after it and Delete before it remove it
 * whole as typing does; a chip opened in place takes Enter, Tab, ↑ and ↓
 * first (backlog #1640). True when the key was taken. Shift, Option and Cmd
 * arrows, a selection and a composition stay the browser's.
 */
export function fieldChipKeyDown(el: HTMLElement, e: Keys): boolean {
  if (openFieldChipKeyDown(el, e)) return true
  const side = SIDES[e.key]
  if (side === undefined || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent?.isComposing === true) return false
  if (window.getSelection()?.isCollapsed !== true) return false
  const scope = scopeAtCaret(el)
  const chip = scope === null ? null : chipBesideCursor(scope, side, isClosedFieldChip)
  if (chip === null) return false
  e.preventDefault()
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    setCursorBesideChip(chip, side)
    return true
  }
  setCursorBesideChip(chip, 'left')
  const from = getCursorOffset(el)
  insertInto(el, { content: '', from, to: from + chip.textContent.length })
  return true
}

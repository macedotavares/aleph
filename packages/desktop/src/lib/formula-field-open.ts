// A reference's chip opened in place, to swap or edit the one reference
// (backlog #1640, docs/plans/formula-field-chips.md D6's note and As built).
// The gesture is the one an image's chip and a clone take to edit in place:
// a double press, or Enter with the chip selected (a Shift+arrow selection
// that holds the chip alone). The chip opens as the text it spells
// (`[@Price]`, `PARENT[@Unit price]`, `invoice[Total]`), the caret after its
// opening bracket, and the formula's picker is asked to open there as a typed
// `[` opens it (`FIELD_OPEN_EVENT`). A pick replaces the property. Enter, Esc,
// the caret stepping out of it and the editor's blur close it.
//
// Opening and closing change no text: only the chip's class and attributes,
// so nothing is saved or undone for them. A pick goes in through the
// editor's insert, one undo step; the repair (`repairFieldChips`) then closes
// the chip it changed (`settleOpenFieldChip`) and draws it from its text. A
// key typed in it changes the reference, and the repair draws the text as
// typed: a reference again as a chip, anything else as text and links.
//
// The chip is one target: its pills take no pointer, so a press anywhere on
// it is the chip's and opens no node; their `data-link-id` stays, so a
// rename still follows into the label. A single press selects the chip, as
// an image's chip takes it (#1642, `formula-field-select.ts`).

import { appendBodyPiece, setCursorBesideChip } from './editor-dom.js'
import { appendFieldChip, FIELD_CHIP_CLASS, formulaTextParts, holdsFormulaText, isFieldChip, writtenText } from './formula-field-dom.js'
import { clearFieldChipSelection, selectedFieldChipKeyDown, selectFieldChip } from './formula-field-select.js'
import { FORMULA_CHIP_CLASS } from './inline-formula-dom.js'

/** Sent on the editor as a chip opens: the formula's picker reads it as a typed key (`useFormulaAssist`). */
export const FIELD_OPEN_EVENT = 'aleph:formula-field-open'
const OPEN = 'is-open'
/** Set on an open chip: the reference it spelled as it opened, which a change is read against. */
const OPENED_AS = 'data-field-opened'
const OPEN_BODY = `.${FORMULA_CHIP_CLASS}.is-open > .formula-body`
const ZWSP_RE = /\u200B/gu

/** A reference's chip at rest: an arrow against it selects it, Backspace takes it whole. */
export const isClosedFieldChip = (node: Node): boolean => isFieldChip(node) && !(node as HTMLElement).classList.contains(OPEN)

/** The open chip in `el`, if one is: one at a time. */
export function openFieldChipIn(el: HTMLElement): HTMLElement | null {
  return el.querySelector<HTMLElement>(`.${FIELD_CHIP_CLASS}.${OPEN}`)
}

/** Whether `chip` opens in `el`: directly in a formula's editable text, or in a sentence's open formula. A sentence's closed formula opens first (FX5). */
export function opensIn(el: HTMLElement, chip: HTMLElement): boolean {
  if (el.getAttribute('contenteditable') === 'false' || !el.hasAttribute('contenteditable') || !el.contains(chip)) return false
  const parent = chip.parentElement
  if (parent === el) return holdsFormulaText(el)
  return parent?.matches(OPEN_BODY) === true
}

/** Open `chip`, the caret after its opening bracket; another open in `el` closes first. The picker is asked to open. */
export function openFieldChip(el: HTMLElement, chip: HTMLElement): void {
  const other = openFieldChipIn(el)
  if (other !== null && other !== chip) closeFieldChip(other, null)
  if (document.activeElement !== el) el.focus()
  clearFieldChipSelection(el)
  chip.removeAttribute('contenteditable')
  chip.classList.add(OPEN)
  chip.setAttribute(OPENED_AS, writtenText(chip))
  const lead = chip.querySelector(':scope > .formula-field-mark')?.firstChild
  if (lead instanceof Text) window.getSelection()?.collapse(lead, lead.length)
  el.dispatchEvent(new CustomEvent(FIELD_OPEN_EVENT))
}

/**
 * Close `chip`: a chip again, the caret set beside it on `side` (null: the
 * caret stays where it is). One whose reference changed while open (a pick)
 * is drawn again from its text, so its pieces stand as a chip's do; the
 * chip back. Text that is no reference any more is left to the repair.
 */
function closeFieldChip(chip: HTMLElement, side: 'left' | 'right' | null): HTMLElement {
  const was = chip.getAttribute(OPENED_AS)
  chip.classList.remove(OPEN)
  chip.removeAttribute(OPENED_AS)
  chip.setAttribute('contenteditable', 'false')
  let out = chip
  const text = writtenText(chip)
  const [only, ...more] = text === was ? [] : formulaTextParts(text, 0)
  if (only?.kind === 'field' && more.length === 0) {
    const fresh = document.createDocumentFragment()
    out = appendFieldChip(fresh, only, appendBodyPiece)
    chip.replaceWith(fresh)
  }
  if (side !== null) setCursorBesideChip(out, side)
  return out
}

/** Whether the caret stands in `chip`. */
function caretIn(chip: HTMLElement): boolean {
  const node = window.getSelection()?.anchorNode ?? null
  return node !== null && chip.contains(node)
}

/**
 * Before the repair reads `scope` (D8): an open chip whose reference changed
 * closes. A reference still, as a pick leaves it, it is drawn again and the
 * caret stands after it; text that is no reference keeps the caret where it
 * was typed, and the repair draws it as text.
 */
export function settleOpenFieldChip(scope: HTMLElement): void {
  const open = scope.querySelector<HTMLElement>(`:scope > .${FIELD_CHIP_CLASS}.${OPEN}`)
  if (open === null || writtenText(open) === open.getAttribute(OPENED_AS)) return
  const [only, ...more] = formulaTextParts(writtenText(open), 0)
  closeFieldChip(open, only?.kind === 'field' && more.length === 0 && caretIn(open) ? 'right' : null)
}

/** How far a point stands from `chip`'s start or its end: 'start' or 'end' at an edge, null inside. */
function edgeAt(chip: HTMLElement, node: Node, offset: number): 'start' | 'end' | null {
  const before = document.createRange()
  before.selectNodeContents(chip)
  before.setEnd(node, offset)
  if (before.toString() === '') return 'start'
  const after = document.createRange()
  after.selectNodeContents(chip)
  after.setStart(node, offset)
  return after.toString() === '' ? 'end' : null
}

/**
 * At a change of the selection: the open chip closes once the selection has
 * left it, and as the caret steps onto its edge, the caret then beside it.
 */
export function followFieldSelection(el: HTMLElement): void {
  const open = openFieldChipIn(el)
  const sel = window.getSelection()
  const range = open === null || sel === null || sel.rangeCount === 0 ? null : sel.getRangeAt(0)
  if (open === null || range === null) return
  const held = open.contains(range.startContainer) || open.contains(range.endContainer)
  const edge = held && range.collapsed ? edgeAt(open, range.startContainer, range.startOffset) : null
  if (!held) closeFieldChip(open, null)
  else if (edge !== null) closeFieldChip(open, edge === 'start' ? 'left' : 'right')
}

/** The editor's blur: an open chip closes where it stands, and a selected one steps out. */
export function closeFieldChipsIn(el: HTMLElement): void {
  clearFieldChipSelection(el)
  const open = openFieldChipIn(el)
  if (open !== null) closeFieldChip(open, null)
}

/** The chip a selection in `el` holds alone, as Shift+→ over it leaves it; null otherwise. */
function selectedChip(el: HTMLElement): HTMLElement | null {
  const sel = window.getSelection()
  if (sel === null || sel.rangeCount === 0 || sel.isCollapsed) return null
  const range = sel.getRangeAt(0)
  if (!el.contains(range.commonAncestorContainer)) return null
  const held = Array.from(el.querySelectorAll<HTMLElement>(`.${FIELD_CHIP_CLASS}`)).filter((chip) => range.intersectsNode(chip))
  const [chip, ...more] = held
  if (chip === undefined || more.length > 0 || !isClosedFieldChip(chip)) return null
  return range.toString().replace(ZWSP_RE, '') === chip.textContent ? chip : null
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

/**
 * The keys that open and cancel, asked before the picker's: a selected
 * chip's keys first (#1642: Enter opens it); Enter with a selection holding
 * a chip alone opens it; Esc closes an open chip as it stands, the caret
 * after it, and the picker with it. True when the key was taken.
 */
export function fieldChipOpenKeyDown(el: HTMLElement, e: Keys): boolean {
  const openIfHere = (chip: HTMLElement) => {
    if (opensIn(el, chip)) openFieldChip(el, chip)
  }
  if (selectedFieldChipKeyDown(el, e, openIfHere)) return true
  if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent?.isComposing === true) return false
  const open = openFieldChipIn(el)
  if (open !== null && e.key === 'Escape') {
    closeFieldChip(open, 'right')
    e.preventDefault()
    return true
  }
  const chip = open === null && e.key === 'Enter' && !e.shiftKey ? selectedChip(el) : null
  if (chip === null || !opensIn(el, chip)) return false
  openFieldChip(el, chip)
  e.preventDefault()
  return true
}

/**
 * An open chip's keys the picker left: Enter closes it, the caret after it,
 * as a renamed image's Enter keeps the name; Tab, ↑ and ↓ close it and go on
 * as the row's. True when the key was taken.
 */
export function openFieldChipKeyDown(el: HTMLElement, e: Keys): boolean {
  const open = openFieldChipIn(el)
  if (open === null || e.nativeEvent?.isComposing === true) return false
  if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
    closeFieldChip(open, 'right')
    e.preventDefault()
    return true
  }
  if (e.key === 'Tab' || e.key === 'ArrowUp' || e.key === 'ArrowDown') closeFieldChip(open, 'right')
  return false
}

/**
 * The presses on the chips in `el`, as on an image's chip: a single press
 * anywhere on one selects it, the editor focused and the caret parked after
 * it (#1642); a double press opens it. Its pills take no pointer
 * (outliner.css), so no press opens a node. Any other press clears the
 * selected chip. Modified presses and presses on a chip that can't open
 * here stay the editor's. The function that stops listening.
 */
export function fieldChipPresses(el: HTMLElement): () => void {
  const onPress = (e: MouseEvent) => {
    clearFieldChipSelection(el)
    if (e.button !== 0 || e.shiftKey || e.metaKey || e.altKey || e.ctrlKey) return
    const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(`.${FIELD_CHIP_CLASS}`) : null
    if (chip === null || !isClosedFieldChip(chip) || !opensIn(el, chip)) return
    e.preventDefault()
    if (e.detail >= 2) {
      e.stopPropagation()
      openFieldChip(el, chip)
      return
    }
    // The press is the chip's: the editor takes the focus whatever the
    // browser would make of a press on an element that takes no caret.
    if (document.activeElement !== el) el.focus()
    setCursorBesideChip(chip, 'right')
    selectFieldChip(el, chip)
  }
  el.addEventListener('mousedown', onPress, true)
  return () => {
    el.removeEventListener('mousedown', onPress, true)
  }
}

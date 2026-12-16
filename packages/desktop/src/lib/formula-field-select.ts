// A reference's chip selected whole, as an image's chip is (backlog #1642,
// docs/plans/formula-field-chips.md D7): an arrow against the chip, or a
// press on it, selects it, and the caret stays parked beside it, hidden
// while the chip is the selection. A further arrow moves the caret past it
// on the arrow's side; Enter opens it in place (#1640); Backspace or Delete
// removes it whole, as typing does, one undo step; Esc steps out, the caret
// after it; any other key steps out and means what it says, at the parked
// caret. The caret moving off the chip's side, a press and the blur clear
// it. The state is the chip's `data-selected`, as an image chip's is, so a
// draw of the editor drops it.
//
// This module imports nothing of the chip's opening: `fieldChipOpenKeyDown`
// asks it first and hands it the opening.

import { getCursorOffset, setCursorBesideChip } from './editor-dom.js'
import { FIELD_CHIP_CLASS } from './formula-field-dom.js'
import { insertInto } from './insert-link.js'

const SELECTED = 'data-selected'
const ZWSP_RE = /\u200B/gu
/** Keys that only modify another: pressing one alone leaves the chip selected, so Cmd+Z still reaches the row. */
const MODIFIERS = new Set(['Shift', 'Meta', 'Control', 'Alt', 'CapsLock', 'Fn'])

/** The selected chip in `el`, if one is. */
export function selectedFieldChipIn(el: HTMLElement): HTMLElement | null {
  return el.querySelector<HTMLElement>(`.${FIELD_CHIP_CLASS}[${SELECTED}]`)
}

/** Select `chip`, the caret left where it stands; another selected in `el` steps out first. */
export function selectFieldChip(el: HTMLElement, chip: HTMLElement): void {
  const other = selectedFieldChipIn(el)
  if (other !== null && other !== chip) other.removeAttribute(SELECTED)
  chip.setAttribute(SELECTED, 'true')
}

/** Clear the selected chip in `el`, if one is. */
export function clearFieldChipSelection(el: HTMLElement): void {
  selectedFieldChipIn(el)?.removeAttribute(SELECTED)
}

/** Remove `chip` whole through the editor's insert, so it saves and undoes as typing (D6). */
export function removeFieldChip(el: HTMLElement, chip: HTMLElement): void {
  setCursorBesideChip(chip, 'left')
  const from = getCursorOffset(el)
  insertInto(el, { content: '', from, to: from + chip.textContent.length })
}

/** Whether nothing but zero-width spaces stands between the point and `chip`, on either side. */
function besideChip(chip: HTMLElement, node: Node, offset: number): boolean {
  const range = document.createRange()
  range.setStartAfter(chip)
  if (range.comparePoint(node, offset) >= 0) {
    range.setEnd(node, offset)
  } else {
    range.setEndBefore(chip)
    if (range.comparePoint(node, offset) > 0) return false
    range.setStart(node, offset)
  }
  return range.toString().replace(ZWSP_RE, '') === ''
}

/** At a change of the selection: a selected chip steps out once the caret no longer stands beside it. */
export function followSelectedFieldChip(el: HTMLElement): void {
  const chip = selectedFieldChipIn(el)
  if (chip === null) return
  const sel = window.getSelection()
  const range = sel === null || sel.rangeCount === 0 ? null : sel.getRangeAt(0)
  if (range === null || !range.collapsed || !besideChip(chip, range.startContainer, range.startOffset)) chip.removeAttribute(SELECTED)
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
 * The keys of a selected chip, asked before every other key of the editor:
 * Enter opens it (`open`), Backspace and Delete remove it whole, ← and →
 * put the caret beside it on their side, Esc beside it on the right. Any
 * other key steps out and is left to the editor. True when the key was taken.
 */
export function selectedFieldChipKeyDown(el: HTMLElement, e: Keys, open: (chip: HTMLElement) => void): boolean {
  const chip = selectedFieldChipIn(el)
  if (chip === null || MODIFIERS.has(e.key)) return false
  chip.removeAttribute(SELECTED)
  if (!chip.isConnected || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent?.isComposing === true) return false
  if (e.key === 'Enter') open(chip)
  else if (e.key === 'Backspace' || e.key === 'Delete') removeFieldChip(el, chip)
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Escape') setCursorBesideChip(chip, e.key === 'ArrowLeft' ? 'left' : 'right')
  else return false
  e.preventDefault()
  return true
}

// A formula in a sentence under the caret (FX5, docs/plans/fx5-formulas-in-a-sentence.md
// 2.21 and 2.22). A chip opens as the caret enters it and closes as the caret
// leaves, by its attributes and one class: no node is replaced, so the editor
// keeps the focus and the caret its place. `{` then `=` makes one, open, and a
// `}` typed at the end of its body closes it. A repair pass after each input
// wraps a whole `{=…}` standing as text (a paste, a `}` typed by hand) and
// unwraps a chip whose marks are cut.
//
// Apart from `inline-formula-dom.ts`, which `editor-dom.ts` imports to draw
// and read a chip: these gestures use the editor's own caret helpers.

import { readInlineFormulaAt } from '@aleph/shared'
import { caretAtTextEdge } from './caret-lines.js'
import {
  appendBodyPiece,
  caretInInlineCode,
  chipBesideCursor,
  ensureTrailingTextNode,
  getCursorOffset,
  setCursorAt,
  setCursorBesideChip,
} from './editor-dom.js'
import { keptInlineBody } from './formula-text.js'
import { appendFormulaChip, FORMULA_CHIP_CLASS, marksWhole, readFormulaChip, takesInlineFormulas } from './inline-formula-dom.js'
import { insertInto } from './insert-link.js'
import { ringRowBell } from './row-bell.js'

const ZWSP = '\u200B'
const OPEN = 'is-open'
/** Set on an open chip beside its class: the drawn caret's observer hears it (`useDrawnCaret`). */
const OPEN_ATTR = 'data-formula-open'
const CLOSED = `.${FORMULA_CHIP_CLASS}:not(.${OPEN})`

const isClosedChip = (node: HTMLElement): boolean => node.matches(CLOSED)
const bodyOf = (chip: HTMLElement): HTMLElement | null => chip.querySelector<HTMLElement>(':scope > .formula-body')

/** The open chip in `el`, if one is: one at a time. */
export function openChipIn(el: HTMLElement): HTMLElement | null {
  return el.querySelector<HTMLElement>(`.${FORMULA_CHIP_CLASS}.${OPEN}`)
}

/** Whether the caret stands in an open chip in `el`: the row's own triggers are off there (2.22). */
export function caretInOpenChip(el: HTMLElement): boolean {
  const node = window.getSelection()?.anchorNode ?? null
  const at = node instanceof Element ? node : (node?.parentElement ?? null)
  return at !== null && el.contains(at) && at.closest(`.${FORMULA_CHIP_CLASS}.${OPEN}`) !== null
}

/** A text node at `edge` of `body` for the caret to stand in: a zero-width space is put there when a link or nothing is. */
function footholdAt(body: HTMLElement, edge: 'start' | 'end'): { node: Text; offset: number } {
  const at = edge === 'start' ? body.firstChild : body.lastChild
  if (at instanceof Text) return { node: at, offset: edge === 'start' ? 0 : at.length }
  const space = document.createTextNode(ZWSP)
  if (edge === 'start') body.prepend(space)
  else body.append(space)
  return { node: space, offset: edge === 'start' ? 0 : 1 }
}

/** Put the caret at `edge` of `chip`'s body. */
function caretToBody(chip: HTMLElement, edge: 'start' | 'end'): void {
  const body = bodyOf(chip)
  if (body === null) return
  const spot = footholdAt(body, edge)
  window.getSelection()?.collapse(spot.node, spot.offset)
}

/** Open `chip`, the caret at `at` of its body; another chip open in `el` closes first. */
export function openChip(el: HTMLElement, chip: HTMLElement, at: 'start' | 'end'): void {
  const other = openChipIn(el)
  if (other !== null && other !== chip) closeChip(other, null)
  chip.removeAttribute('contenteditable')
  chip.classList.add(OPEN)
  chip.setAttribute(OPEN_ATTR, '')
  caretToBody(chip, at)
}

/**
 * Close `chip`: the caret first set beside it on `side` (null: the caret is
 * already elsewhere), then its body drawn again from the formula it reads
 * when its text is not the canonical one (`sum(` typed for `SUM(`, a link at
 * an edge with no space beside it).
 */
export function closeChip(chip: HTMLElement, side: 'left' | 'right' | null): void {
  if (side !== null) setCursorBesideChip(chip, side)
  chip.setAttribute('contenteditable', 'false')
  chip.classList.remove(OPEN)
  chip.removeAttribute(OPEN_ATTR)
  const read = readFormulaChip(chip, [])
  const body = bodyOf(chip)
  if (read === null || body === null) return
  const fresh = bodyOf(appendFormulaChip(document.createElement('span'), read.body, appendBodyPiece))
  if (fresh !== null && fresh.textContent !== body.textContent) body.replaceChildren(...fresh.childNodes)
}

/** Whether the caret stands collapsed. */
function collapsed(): boolean {
  return window.getSelection()?.isCollapsed ?? false
}

/** Take `chip` out of the row's text, through the editor's own insert, so it is saved and undone as typing. */
function removeChip(el: HTMLElement, chip: HTMLElement): void {
  closeChip(chip, 'left')
  const from = getCursorOffset(el)
  insertInto(el, { content: '', from, to: from + chip.textContent.length })
}

/** The keys a keydown carries. */
interface Keys {
  key: string
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  ctrlKey: boolean
}

const plain = (k: Keys): boolean => !k.shiftKey && !k.altKey && !k.metaKey && !k.ctrlKey

/**
 * 2.21's keys, before the row's own: true when the key was taken. A closed
 * chip opens from the caret beside it; an open one closes as the caret steps
 * out of its body, at Enter or Esc, or before Tab, ↑ or ↓, which then run as
 * the row's. An empty one goes at Backspace or Delete; a full one rings the
 * bell at its edge, where the key would cut a mark.
 */
export function formulaKeyDown(el: HTMLElement, k: Keys): boolean {
  const open = openChipIn(el)
  const body = open === null ? null : bodyOf(open)
  if (open === null || body === null) return plain(k) && openingKey(el, k.key)
  if (k.key === 'Escape' || (k.key === 'Enter' && !k.metaKey && !k.ctrlKey)) {
    closeChip(open, 'right')
    return true
  }
  if (k.key === 'Tab' || ((k.key === 'ArrowUp' || k.key === 'ArrowDown') && plain(k))) {
    closeChip(open, 'right')
    return false
  }
  return plain(k) && collapsed() && edgeKey(el, open, body, k.key)
}

/** A closed chip beside the caret opens at →, ←, Delete or Backspace, the caret at the body's near end. */
function openingKey(el: HTMLElement, key: string): boolean {
  const side = key === 'ArrowRight' || key === 'Delete' ? 'right' : key === 'ArrowLeft' || key === 'Backspace' ? 'left' : null
  const chip = side === null ? null : chipBesideCursor(el, side, isClosedChip)
  if (side === null || chip === null) return false
  openChip(el, chip, side === 'right' ? 'start' : 'end')
  return true
}

/** An open chip's keys at a collapsed caret: ← and → step out at the body's edges, Backspace and Delete take an empty chip or ring the bell at an edge. */
function edgeKey(el: HTMLElement, open: HTMLElement, body: HTMLElement, key: string): boolean {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const side = key === 'ArrowLeft' ? 'left' : 'right'
    if (!caretAtTextEdge(body, side === 'left' ? 'start' : 'end')) return false
    closeChip(open, side)
    return true
  }
  if (key !== 'Backspace' && key !== 'Delete') return false
  if (body.textContent.replaceAll(ZWSP, '') === '' && body.children.length === 0) {
    removeChip(el, open)
    return true
  }
  if (!caretAtTextEdge(body, key === 'Backspace' ? 'start' : 'end')) return false
  ringRowBell(el)
  return true
}

/**
 * At a change of the selection (2.21): an open chip closes once both ends of
 * the selection have left it, and a caret in one of its marks, or between its
 * parts, moves to the nearest edge of its body.
 */
export function followSelection(el: HTMLElement): void {
  const open = openChipIn(el)
  const sel = window.getSelection()
  if (open === null || sel === null || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  if (!open.contains(range.startContainer) && !open.contains(range.endContainer)) {
    closeChip(open, null)
    return
  }
  if (!range.collapsed) return
  const node = range.startContainer
  const mark = (node instanceof Element ? node : node.parentElement)?.closest('.formula-mark') ?? null
  if (node === open) caretToBody(open, range.startOffset <= 1 ? 'start' : 'end')
  else if (mark !== null && open.contains(mark)) caretToBody(open, mark === open.firstElementChild ? 'start' : 'end')
}

/** A press on a closed chip in `el` opens it, the caret at its body's end (2.21); true when it did. */
export function openChipAtPress(el: HTMLElement, target: EventTarget | null): boolean {
  const chip = target instanceof Element ? target.closest<HTMLElement>(CLOSED) : null
  if (chip === null || !el.contains(chip)) return false
  if (document.activeElement !== el) el.focus()
  openChip(el, chip, 'end')
  return true
}

/**
 * `=` typed right after `{` (2.22), the caret collapsed in text outside code
 * and outside an open chip, where the editor takes formulas: `{=}` replaces
 * the `{`, through the editor's own insert, and opens with the caret in its
 * body. True when it did, and the key is to go no further.
 */
export function wrapTypedFormula(el: HTMLElement, data: string | null): boolean {
  if (data !== '=' || !takesInlineFormulas(el) || caretInOpenChip(el)) return false
  const sel = window.getSelection()
  const text = sel?.isCollapsed === true ? sel.anchorNode : null
  if (sel === null || !(text instanceof Text) || !el.contains(text) || text.data[sel.anchorOffset - 1] !== '{') return false
  const at = getCursorOffset(el)
  if (caretInInlineCode(el, at)) return false
  insertInto(el, { content: '{=}', from: at - 1, to: at })
  const after = window.getSelection()
  const chip = after?.anchorNode?.childNodes[after.anchorOffset - 1]
  if (!(chip instanceof HTMLElement) || !isClosedChip(chip)) return false
  openChip(el, chip, 'start')
  return true
}

/**
 * `}` typed at the end of an open chip's body, where it ends the formula
 * (2.2: outside a string and outside a brace the body opened), closes the
 * chip, the caret after it, as → does. Anywhere else the brace is a
 * character of the formula. True when it closed, and the key is to go no
 * further.
 */
export function closeTypedBrace(el: HTMLElement, data: string | null): boolean {
  if (data !== '}' || !collapsed() || !caretInOpenChip(el)) return false
  const open = openChipIn(el)
  const body = open === null ? null : bodyOf(open)
  if (open === null || body === null || !caretAtTextEdge(body, 'end') || readFormulaChip(open, []) === null) return false
  closeChip(open, 'right')
  return true
}

/** The text nodes of `el` a formula written as text can stand in: none inside a chip, a link, code or anything closed to typing. */
function looseText(el: HTMLElement): Text[] {
  const out: Text[] = []
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
    const parent = n.parentElement
    if (parent !== null && parent.closest(`.${FORMULA_CHIP_CLASS}, .inline-link, .file-chip, .web-link, .auto-link, code, [contenteditable="false"]`) === null)
      out.push(n as Text)
  }
  return out
}

/** Make the first whole `{=…}` in `text` a chip, and go on with the text after it. */
function wrapLoose(text: Text): void {
  let i = text.data.indexOf('{=')
  let found = i < 0 ? null : readInlineFormulaAt(text.data, i)
  while (i >= 0 && found === null) {
    i = text.data.indexOf('{=', i + 1)
    found = i < 0 ? null : readInlineFormulaAt(text.data, i)
  }
  if (found === null) return
  const sel = window.getSelection()
  const caret = sel?.isCollapsed === true && sel.anchorNode === text ? sel.anchorOffset : null
  const rest = text.splitText(found.end)
  const chip = appendFormulaChip(document.createDocumentFragment(), keptInlineBody(found.body), appendBodyPiece)
  text.splitText(i).replaceWith(chip)
  if (rest.data === '') rest.data = ZWSP
  if (caret !== null) placeAfterWrap(chip, rest, caret - found.end, caret > i)
  wrapLoose(rest)
}

/** The caret after a wrap: in the text after the chip where it stood, or beside the chip when it stood inside the formula's text; `past` is its offset past the formula's end. */
function placeAfterWrap(chip: HTMLElement, rest: Text, past: number, afterStart: boolean): void {
  if (past >= 0) window.getSelection()?.collapse(rest, Math.min(rest.length, Math.max(past, rest.data === ZWSP ? 1 : 0)))
  else if (afterStart) setCursorBesideChip(chip, 'right')
}

/** A chip whose marks are cut, as the text and links it held. */
function unwrapped(chip: HTMLElement): Node[] {
  return Array.from(chip.childNodes).flatMap((n): Node[] => {
    if (!(n instanceof HTMLElement)) return [n]
    if (n.classList.contains('formula-body')) return Array.from(n.childNodes)
    return n.classList.contains('formula-mark') ? [document.createTextNode(n.textContent)] : [n]
  })
}

/**
 * After an input (2.22), where `repairInlineCode` runs: a chip whose marks
 * are cut is its text again, and a whole `{=…}` standing as text becomes a
 * chip. The caret keeps its place.
 */
export function repairInlineFormulas(el: HTMLElement): void {
  if (!takesInlineFormulas(el)) return
  const broken = Array.from(el.querySelectorAll<HTMLElement>(`.${FORMULA_CHIP_CLASS}`)).filter((chip) => !marksWhole(chip))
  if (broken.length > 0) {
    const at = getCursorOffset(el)
    for (const chip of broken) {
      const parent = chip.parentNode
      chip.replaceWith(...unwrapped(chip))
      // Its text joins the text beside it, where a whole formula can be read again.
      parent?.normalize()
    }
    setCursorAt(el, at)
  }
  const loose = looseText(el).filter((t) => t.data.includes('{='))
  for (const text of loose) wrapLoose(text)
  if (loose.length > 0) ensureTrailingTextNode(el)
}

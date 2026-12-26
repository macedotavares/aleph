// Offsets in a shared row's text, read from and written to the row editor's
// DOM (docs/plans/shared-node.md, D3 and step 7). The shared text holds each
// piece kept whole (a mention, a web link, a file chip, a formula in a
// sentence) as one character, so the editor's element for it counts as one
// here, whatever its label's length. A zero-width space (the caret's anchor
// beside a pill) counts as nothing, and so does an inline code's hidden
// backtick. A property's chip in a formula's text counts as the text it is
// spelled with, as the formula row's shared text holds it.
//
// `editor-dom.ts` counts the editor's visible text, labels included; this
// file counts what the shared document counts, which is what a Loro cursor
// and another member's caret are measured in.

import { FIELD_CHIP_CLASS, writtenText } from './formula-field-dom.js'
import { FORMULA_CHIP_CLASS } from './inline-formula-dom.js'

const ZWSP = '\u200B'

/** A run of the editor's text, or an element the shared text holds as `size` characters. */
type Unit = { text: Text; mark: boolean } | { atom: HTMLElement; size: number }

/** A point in the editor's DOM. */
interface Point {
  node: Node
  offset: number
}

/** How many characters the shared text gives `el`, or null for an element whose children are read. */
function atomSize(el: HTMLElement): number | null {
  const list = el.classList
  if (list.contains(FIELD_CHIP_CLASS)) return writtenText(el).length
  if (list.contains('inline-link') || list.contains('file-chip') || list.contains(FORMULA_CHIP_CLASS)) return 1
  return list.contains('web-link') && el.dataset['href'] !== undefined ? 1 : null
}

/** The editor's units in text order. Text inside an inline code's mark is marked: its backtick is the file's, not the text's. */
function unitsOf(el: HTMLElement): Unit[] {
  const out: Unit[] = []
  const walk = (parent: Node, mark: boolean): void => {
    parent.childNodes.forEach((child) => {
      if (child instanceof Text) out.push({ text: child, mark })
      else if (child instanceof HTMLElement) {
        const size = atomSize(child)
        if (size === null) walk(child, mark || child.classList.contains('code-mark'))
        else out.push({ atom: child, size })
      }
    })
  }
  walk(el, false)
  return out
}

const counts = (char: string, mark: boolean): boolean => char !== ZWSP && !(mark && char === '`')

/** The shared characters in the first `upTo` characters of a text unit. */
function countIn(unit: { text: Text; mark: boolean }, upTo: number): number {
  const data = unit.text.data
  let n = 0
  for (let i = 0; i < upTo && i < data.length; i++) if (counts(data.charAt(i), unit.mark)) n++
  return n
}

/** Where a point inside `atom` stands: before it at its very start, after it anywhere else. */
function besideAtom(atom: HTMLElement, size: number, node: Node, offset: number): number {
  return offset === 0 && (node === atom || node === atom.firstChild) ? 0 : size
}

/** The shared offset of the DOM point (`node`, `offset`) in `el`. A point inside an atom stands before it at its start, after it anywhere else. */
function sharedOffsetAt(el: HTMLElement, node: Node, offset: number): number {
  const point = document.createRange()
  point.setStart(node, offset)
  let total = 0
  for (const unit of unitsOf(el)) {
    const holder = 'atom' in unit ? unit.atom : unit.text
    if ('atom' in unit && (unit.atom === node || unit.atom.contains(node))) return total + besideAtom(unit.atom, unit.size, node, offset)
    if (!('atom' in unit) && unit.text === node) return total + countIn(unit, offset)
    // A unit that starts at the point or after it is past it.
    if (point.comparePoint(holder, 0) >= 0) break
    total += 'atom' in unit ? unit.size : countIn(unit, unit.text.length)
  }
  return total
}

/** Where the shared offset `at` stands in a text unit: after its `left`-th shared character, past the uncounted ones a unit starts with. */
function pointInText(unit: { text: Text; mark: boolean }, left: number): Point {
  const data = unit.text.data
  let seen = 0
  let i = 0
  while (i < data.length && seen < left) {
    if (counts(data.charAt(i), unit.mark)) seen++
    i++
  }
  // A caret after a pill stands after the zero-width space that holds it.
  if (left === 0) while (i < data.length && !counts(data.charAt(i), unit.mark)) i++
  return { node: unit.text, offset: i }
}

/** The DOM point a shared offset stands at in `el`. At the meeting of two units it stays with the one on its left, as a typed letter does. */
function pointAtShared(el: HTMLElement, at: number): Point {
  let left = Math.max(0, at)
  for (const unit of unitsOf(el)) {
    if ('atom' in unit) {
      const parent = unit.atom.parentNode ?? el
      const index = Array.from(parent.childNodes).indexOf(unit.atom)
      if (left === 0) return { node: parent, offset: index }
      if (left < unit.size) return { node: parent, offset: index + 1 }
      left -= unit.size
      continue
    }
    const here = countIn(unit, unit.text.length)
    if (left <= here && (left > 0 || here > 0 || unit.text.data !== '')) return pointInText(unit, left)
    left -= here
  }
  return { node: el, offset: el.childNodes.length }
}

/** The selection in `el` as shared offsets, start first; null when it isn't in `el`. */
export function sharedSelection(el: HTMLElement): [number, number] | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || sel.anchorNode === null || !el.contains(sel.anchorNode)) return null
  const range = sel.getRangeAt(0)
  const start = sharedOffsetAt(el, range.startContainer, range.startOffset)
  const end = range.collapsed ? start : sharedOffsetAt(el, range.endContainer, range.endOffset)
  return [start, Math.max(start, end)]
}

/** The range from the shared offset `start` to `end` in `el`: where another member's caret or selection is drawn. */
export function sharedRange(el: HTMLElement, start: number, end: number): Range {
  const a = pointAtShared(el, start)
  const b = end === start ? a : pointAtShared(el, end)
  const range = document.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  return range
}

/** Select from the shared offset `start` to `end` in `el`. */
export function selectShared(el: HTMLElement, start: number, end: number): void {
  const sel = window.getSelection()
  if (!sel) return
  const range = sharedRange(el, start, end)
  sel.removeAllRanges()
  sel.addRange(range)
}

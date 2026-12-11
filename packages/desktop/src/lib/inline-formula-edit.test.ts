// A formula in a sentence under the caret (FX5 step 9,
// docs/plans/fx5-formulas-in-a-sentence.md 2.21 to 2.23), on a jsdom editor:
// `{` then `=` makes one, the repair pass wraps and unwraps, the keys open and
// close a chip in place, the selection keeps the caret in its body, and a copy
// carries the value as plain text and the formula as Aleph's own.

import { afterEach, describe, expect, it } from 'vitest'
import { present } from '@aleph/shared'
import { caretAtTextEdge } from './caret-lines.js'
import {
  copiedSelection,
  ensureTrailingTextNode,
  getCursorOffset,
  insertContentAtCursor,
  selectOffsets,
  serializeEditorDOM,
  setCursorBesideChip,
  setEditorContent,
} from './editor-dom.js'
import { paintChip } from './inline-formula-dom.js'
import { caretInOpenChip, closeTypedBrace, followSelection, formulaKeyDown, openChip, repairInlineFormulas, wrapTypedFormula } from './inline-formula-edit.js'
import { INSERT_EVENT, type InsertDetail } from './insert-link.js'
import { atomsInRange } from './selection-atoms.js'

const ZWSP = '\u200B'

afterEach(() => {
  document.body.replaceChildren()
})

/** A row's editor holding `content`, which takes the editor's inserts as `useBlockEditor` does. */
function editor(content: string): HTMLDivElement {
  const row = document.createElement('div')
  row.className = 'outline-item-row'
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  row.appendChild(el)
  document.body.appendChild(row)
  setEditorContent(el, content)
  el.addEventListener(INSERT_EVENT, (e) => {
    const { content: inserted, from, to } = (e as CustomEvent<InsertDetail>).detail
    selectOffsets(el, from, to)
    insertContentAtCursor(el, inserted)
  })
  return el
}

const chipOf = (el: HTMLElement): HTMLElement => present(el.querySelector<HTMLElement>('.inline-formula'))
const bodyOf = (el: HTMLElement): HTMLElement => present(chipOf(el).querySelector<HTMLElement>('.formula-body'))
const key = (k: string, mods: Partial<{ shiftKey: boolean; altKey: boolean; metaKey: boolean; ctrlKey: boolean }> = {}) => ({
  key: k,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ctrlKey: false,
  ...mods,
})
const isOpen = (chip: HTMLElement) => chip.classList.contains('is-open') && chip.hasAttribute('data-formula-open') && !chip.hasAttribute('contenteditable')
const isClosed = (chip: HTMLElement) => !chip.classList.contains('is-open') && chip.getAttribute('contenteditable') === 'false'

/** The caret at the end of `el`'s last text node. */
function caretAtEnd(el: HTMLElement): void {
  const texts = [...el.childNodes].filter((n): n is Text => n instanceof Text)
  const last = present(texts[texts.length - 1])
  present(window.getSelection()).collapse(last, last.length)
}

describe('making one: `{` then `=`', () => {
  it('makes `{=}` an open chip with the caret in its body, saved through the editor’s insert', () => {
    const el = editor('we have {')
    caretAtEnd(el)
    expect(wrapTypedFormula(el, '=')).toBe(true)
    const chip = chipOf(el)
    expect(isOpen(chip)).toBe(true)
    expect(caretInOpenChip(el)).toBe(true)
    expect(serializeEditorDOM(el)).toBe('we have {=}')
    // Typed into the body, the formula is the row's.
    const sel = present(window.getSelection())
    const text = present(sel.anchorNode) as Text
    text.insertData(sel.anchorOffset, '1+2')
    expect(serializeEditorDOM(el)).toBe('we have {=1+2}')
  })

  it('makes nothing for another key, after another character, inside code or in a formula row', () => {
    const plain = editor('we have {')
    caretAtEnd(plain)
    expect(wrapTypedFormula(plain, '+')).toBe(false)
    const after = editor('we have (')
    caretAtEnd(after)
    expect(wrapTypedFormula(after, '=')).toBe(false)
    const code = editor('a ~{~')
    present(window.getSelection()).collapse(present(code.querySelector('code')?.firstChild), 1)
    expect(wrapTypedFormula(code, '=')).toBe(false)
    const cell = document.createElement('div')
    cell.className = 'block-title-cell is-formula'
    document.body.appendChild(cell)
    const row = editor('{')
    cell.appendChild(row)
    caretAtEnd(row)
    expect(wrapTypedFormula(row, '=')).toBe(false)
  })
})

/**
 * Type `keys` one by one as the editor's `beforeinput` takes them: the `{=`
 * gesture and the closing brace first, else the character goes in at the
 * caret, as the browser puts it (macedotavares/aleph-backlog#1566).
 */
function typeKeys(el: HTMLElement, keys: string): void {
  for (const ch of keys) {
    if (wrapTypedFormula(el, ch) || closeTypedBrace(el, ch)) continue
    const sel = present(window.getSelection())
    let node = present(sel.anchorNode)
    let at = sel.anchorOffset
    if (!(node instanceof Text)) {
      const next = node.childNodes[at]
      const text = next instanceof Text ? next : document.createTextNode('')
      if (!(next instanceof Text)) node.insertBefore(text, next ?? null)
      node = text
      at = 0
    }
    const text = node as Text
    text.insertData(at, ch)
    sel.collapse(text, at + 1)
  }
}

describe('closing one: `}` typed (backlog #1566)', () => {
  it('a `}` typed at the end of the body closes the chip, the caret after it, with one brace in the text', () => {
    for (const [typed, saved] of [
      ['{=1200*2}', '{=1200*2}'],
      ['{=SUM(1,2)}', '{=SUM(1;2)}'],
    ] as const) {
      const el = editor('we have ')
      caretAtEnd(el)
      typeKeys(el, typed)
      expect(isClosed(chipOf(el)), typed).toBe(true)
      expect(serializeEditorDOM(el)).toBe(`we have ${saved}`)
      typeKeys(el, ' left')
      expect(serializeEditorDOM(el)).toBe(`we have ${saved} left`)
      expect(el.querySelectorAll('.inline-formula')).toHaveLength(1)
    }
  })

  it('a `}` inside a string, or typed before the body’s end, is a character of the formula', () => {
    const el = editor('a ')
    caretAtEnd(el)
    typeKeys(el, '{="x}')
    expect(isOpen(chipOf(el))).toBe(true)
    expect(bodyOf(el).textContent.replaceAll(ZWSP, '')).toBe('"x}')
    typeKeys(el, '"}')
    expect(isClosed(chipOf(el))).toBe(true)
    expect(serializeEditorDOM(el)).toBe('a {="x}"}')
    const mid = editor('a {=12} b')
    openChip(mid, chipOf(mid), 'start')
    expect(closeTypedBrace(mid, '}')).toBe(false)
    expect(isOpen(chipOf(mid))).toBe(true)
  })
})

describe('a formula at the end of a row (backlog #1564)', () => {
  /** Whether `el` ends in the zero-width space the caret stands in after its last chip. */
  const footholdAfter = (el: HTMLElement): boolean => {
    const last = el.lastChild
    return last instanceof Text && last.data === ZWSP && last.previousSibling === chipOf(el)
  }

  it('made by `{` then `=` at the end, open or closed, the chip has the caret’s space after it', () => {
    for (const close of ['}', 'ArrowRight']) {
      const el = editor('a spare line {')
      caretAtEnd(el)
      expect(wrapTypedFormula(el, '=')).toBe(true)
      expect(footholdAfter(el), 'open').toBe(true)
      typeKeys(el, '1+2')
      if (close === '}') typeKeys(el, '}')
      else formulaKeyDown(el, key('ArrowRight'))
      expect(isClosed(chipOf(el)), close).toBe(true)
      expect(footholdAfter(el), close).toBe(true)
      expect(serializeEditorDOM(el)).toBe('a spare line {=1+2}')
    }
  })

  it('an empty text node after a last chip takes the space; text after it is left as it is', () => {
    const el = editor('a {=1+2} b')
    present(el.lastChild).textContent = ''
    ensureTrailingTextNode(el)
    expect(footholdAfter(el)).toBe(true)
    expect(el.childNodes).toHaveLength(3)
    const words = editor('a {=1+2} b')
    ensureTrailingTextNode(words)
    expect(words.textContent).toBe('a {=1+2} b')
  })
})

describe('the repair pass', () => {
  it('wraps a whole formula standing as text, the caret keeping its place', () => {
    const el = editor('a ')
    present(el.firstChild).textContent = 'a {=1+2} b'
    present(window.getSelection()).collapse(present(el.firstChild), 10)
    repairInlineFormulas(el)
    expect(isClosed(chipOf(el))).toBe(true)
    expect(serializeEditorDOM(el)).toBe('a {=1+2} b')
    expect(getCursorOffset(el)).toBe(10)
  })

  it('leaves a formula with no end as text', () => {
    const el = editor('a ')
    present(el.firstChild).textContent = 'a {=1+2 b'
    repairInlineFormulas(el)
    expect(el.querySelector('.inline-formula')).toBeNull()
  })

  it('unwraps a chip whose mark was cut, leaving its text where it stood', () => {
    const el = editor('a {=1+2} b')
    const chip = chipOf(el)
    openChip(el, chip, 'end')
    present(chip.lastElementChild).remove()
    const before = el.textContent
    repairInlineFormulas(el)
    expect(el.querySelector('.inline-formula')).toBeNull()
    expect(el.textContent).toBe(before)
  })
})

describe('the keys (2.21)', () => {
  it('→ before a closed chip opens it at its body’s start, and → at its end closes it, the caret after', () => {
    const el = editor('we have {=1+2} left')
    const chip = chipOf(el)
    setCursorBesideChip(chip, 'left')
    expect(formulaKeyDown(el, key('ArrowRight'))).toBe(true)
    expect(isOpen(chip)).toBe(true)
    expect(caretAtTextEdge(bodyOf(el), 'start')).toBe(true)
    present(window.getSelection()).collapse(present(bodyOf(el).firstChild), 3)
    expect(formulaKeyDown(el, key('ArrowRight'))).toBe(true)
    expect(isClosed(chip)).toBe(true)
    expect(getCursorOffset(el)).toBe('we have {=1+2}'.length)
  })

  it('← and Backspace after a closed chip open it at its end; ← at its start closes it, the caret before', () => {
    for (const k of ['ArrowLeft', 'Backspace']) {
      const el = editor('we have {=1+2} left')
      const chip = chipOf(el)
      setCursorBesideChip(chip, 'right')
      expect(formulaKeyDown(el, key(k))).toBe(true)
      expect(isOpen(chip)).toBe(true)
      expect(caretAtTextEdge(bodyOf(el), 'end')).toBe(true)
      expect(serializeEditorDOM(el)).toBe('we have {=1+2} left')
    }
    const el = editor('we have {=1+2} left')
    const chip = chipOf(el)
    openChip(el, chip, 'start')
    expect(formulaKeyDown(el, key('ArrowLeft'))).toBe(true)
    expect(isClosed(chip)).toBe(true)
    expect(getCursorOffset(el)).toBe('we have '.length)
  })

  it('Shift, Option and Cmd with an arrow leave a closed chip to the browser', () => {
    const el = editor('we have {=1+2} left')
    setCursorBesideChip(chipOf(el), 'left')
    for (const mods of [{ shiftKey: true }, { altKey: true }, { metaKey: true }]) expect(formulaKeyDown(el, key('ArrowRight', mods))).toBe(false)
    expect(isClosed(chipOf(el))).toBe(true)
  })

  it('Enter and Esc close an open chip, the caret after it, and make no row', () => {
    for (const k of ['Enter', 'Escape']) {
      const el = editor('we have {=1+2} left')
      openChip(el, chipOf(el), 'start')
      expect(formulaKeyDown(el, key(k))).toBe(true)
      expect(isClosed(chipOf(el))).toBe(true)
      expect(getCursorOffset(el)).toBe('we have {=1+2}'.length)
    }
  })

  it('Tab, ↑ and ↓ close it and go on to the row', () => {
    for (const k of ['Tab', 'ArrowUp', 'ArrowDown']) {
      const el = editor('we have {=1+2} left')
      openChip(el, chipOf(el), 'start')
      expect(formulaKeyDown(el, key(k))).toBe(false)
      expect(isClosed(chipOf(el))).toBe(true)
    }
  })

  it('Backspace or Delete in an empty one takes the whole `{=}` out', () => {
    for (const k of ['Backspace', 'Delete']) {
      const el = editor('we have {=} left')
      openChip(el, chipOf(el), 'start')
      expect(formulaKeyDown(el, key(k))).toBe(true)
      expect(el.querySelector('.inline-formula')).toBeNull()
      expect(serializeEditorDOM(el)).toBe('we have  left')
    }
  })

  it('Backspace at a full one’s start and Delete at its end ring the bell and change nothing', () => {
    for (const [k, at] of [
      ['Backspace', 'start'],
      ['Delete', 'end'],
    ] as const) {
      const el = editor('we have {=1+2} left')
      openChip(el, chipOf(el), at)
      expect(formulaKeyDown(el, key(k))).toBe(true)
      expect(isOpen(chipOf(el))).toBe(true)
      expect(serializeEditorDOM(el)).toBe('we have {=1+2} left')
      expect(el.closest('.outline-item-row')?.hasAttribute('data-bell')).toBe(true)
    }
  })

  it('one chip is open at a time', () => {
    const el = editor('{=1} and {=2}')
    const [first, second] = [...el.querySelectorAll<HTMLElement>('.inline-formula')].map((c) => present(c))
    openChip(el, present(first), 'end')
    openChip(el, present(second), 'start')
    expect(isClosed(present(first))).toBe(true)
    expect(isOpen(present(second))).toBe(true)
  })

  it('closing draws the body again from its formula: a space typed after the edge space goes', () => {
    const el = editor('a {=} b')
    openChip(el, chipOf(el), 'start')
    const sel = present(window.getSelection())
    const text = present(sel.anchorNode) as Text
    text.insertData(text.length, '1+2')
    expect(bodyOf(el).textContent).toBe(`${ZWSP}1+2`)
    formulaKeyDown(el, key('Escape'))
    expect(bodyOf(el).textContent).toBe('1+2')
    expect(serializeEditorDOM(el)).toBe('a {=1+2} b')
  })
})

describe('the selection (2.21)', () => {
  it('a caret in a mark moves into the body; a selection that left closes the chip', () => {
    const el = editor('we have {=1+2} left')
    const chip = chipOf(el)
    openChip(el, chip, 'end')
    present(window.getSelection()).collapse(present(chip.firstElementChild?.firstChild), 1)
    followSelection(el)
    expect(caretAtTextEdge(bodyOf(el), 'start')).toBe(true)
    present(window.getSelection()).collapse(present(chip.lastElementChild?.firstChild), 0)
    followSelection(el)
    expect(caretAtTextEdge(bodyOf(el), 'end')).toBe(true)
    present(window.getSelection()).collapse(present(el.firstChild), 2)
    followSelection(el)
    expect(isClosed(chip)).toBe(true)
  })

  it('a range selection covering a closed chip takes it as an atom, for its band', () => {
    const el = editor('we have {=1+2} left')
    const range = document.createRange()
    range.selectNodeContents(el)
    expect(atomsInRange(range)).toContain(chipOf(el))
  })
})

describe('copy (2.23)', () => {
  it('a selection holding a chip copies its value as plain text and its formula as Aleph’s own', () => {
    const el = editor('we have {=1+2} left')
    paintChip(chipOf(el), 'k', { value: { kind: 'number', value: 3 } })
    const range = document.createRange()
    range.selectNodeContents(el)
    present(window.getSelection()).removeAllRanges()
    present(window.getSelection()).addRange(range)
    expect(copiedSelection(el)).toEqual({ aleph: 'we have {=1+2} left', plain: 'we have 3 left' })
  })

  it('a chip with no value yet copies as its formula', () => {
    const el = editor('we have {=1+2} left')
    paintChip(chipOf(el), 'k', { pending: true })
    const range = document.createRange()
    range.selectNodeContents(el)
    present(window.getSelection()).removeAllRanges()
    present(window.getSelection()).addRange(range)
    expect(copiedSelection(el)?.plain).toBe('we have {=1+2} left')
  })
})

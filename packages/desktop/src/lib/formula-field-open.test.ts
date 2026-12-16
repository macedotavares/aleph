// A reference's chip opened in place (backlog #1640): a double press or
// Enter with the chip selected opens it as its text, the caret after its
// opening bracket and the picker asked; a pick closes it as a chip again,
// Esc and the caret leaving close it as it stood; a typed key leaves text.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatOrgLink, present } from '@aleph/shared'
import { getCursorOffset, insertContentAtCursor, selectOffsets, serializeEditorDOM, setEditorContent } from './editor-dom.js'
import { fieldChipKeyDown, repairFieldChips } from './formula-field-edit.js'
import {
  FIELD_OPEN_EVENT,
  fieldChipOpenKeyDown,
  fieldChipPresses,
  followFieldSelection,
  openFieldChip,
  openFieldChipIn,
  opensIn,
} from './formula-field-open.js'
import { openChip } from './inline-formula-edit.js'

const PRICE_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a01'
const QTY_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a02'
const PRICE = formatOrgLink(PRICE_ID, 'X10')
const QTY = formatOrgLink(QTY_ID, 'Qty')
const ZWSP_RE = /\u200B/gu

afterEach(() => {
  document.body.replaceChildren()
})

/** A formula row's editor holding `content`. */
function formulaRow(content: string): HTMLDivElement {
  const cell = document.createElement('div')
  cell.className = 'block-title-cell is-formula'
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  el.tabIndex = 0
  cell.appendChild(el)
  document.body.appendChild(cell)
  setEditorContent(el, content)
  return el
}

function beforeCaret(el: HTMLElement): string {
  const range = present(window.getSelection()).getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(el)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().replace(ZWSP_RE, '')
}

const chips = (el: Element) => Array.from(el.querySelectorAll<HTMLElement>('.formula-field'))

function keys(key: string, extra: Partial<{ shiftKey: boolean }> = {}) {
  return { key, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, preventDefault: vi.fn(), ...extra }
}

/** The pick the picker makes: the editor's insert over the property's label, then the repair, as `takeInserts` runs them. */
function pick(el: HTMLElement, from: number, to: number, content: string): void {
  selectOffsets(el, from, to)
  insertContentAtCursor(el, content)
  repairFieldChips(el)
}

describe('openFieldChip', () => {
  it('opens the chip as its text, the caret after its opening bracket, and asks the picker', () => {
    const el = formulaRow(`=[@${PRICE}]*2`)
    const asked = vi.fn()
    el.addEventListener(FIELD_OPEN_EVENT, asked)
    const chip = present(chips(el)[0])
    openFieldChip(el, chip)
    expect(chip.classList.contains('is-open')).toBe(true)
    expect(chip.hasAttribute('contenteditable')).toBe(false)
    expect(beforeCaret(el)).toBe('=[@')
    // The caret's offset counts the open chip's characters one by one.
    expect(getCursorOffset(el)).toBe(3)
    expect(asked).toHaveBeenCalledTimes(1)
    expect(serializeEditorDOM(el)).toBe(`=[@${PRICE}]*2`)
    // The repair leaves an open chip whose text is unchanged.
    repairFieldChips(el)
    expect(openFieldChipIn(el)).toBe(chip)
  })

  it('opens a chip in a formula’s text or a sentence’s open formula, never in a closed one', () => {
    const row = formulaRow(`=[@${PRICE}]`)
    expect(opensIn(row, present(chips(row)[0]))).toBe(true)
    const plain = document.createElement('div')
    plain.setAttribute('contenteditable', 'true')
    document.body.appendChild(plain)
    setEditorContent(plain, `Sum {=SUM(CHILDREN[${PRICE}])} so far`)
    const chip = present(chips(plain)[0])
    expect(opensIn(plain, chip)).toBe(false)
    openChip(plain, present(plain.querySelector<HTMLElement>('.inline-formula')), 'end')
    expect(opensIn(plain, chip)).toBe(true)
  })
})

describe('a pick in an open chip', () => {
  it('replaces the property, closes the chip as a chip again, the caret after it, the rest untouched', () => {
    const el = formulaRow(`=[@${PRICE}]*2`)
    openFieldChip(el, present(chips(el)[0]))
    pick(el, 3, 3 + 'X10'.length, QTY)
    expect(serializeEditorDOM(el)).toBe(`=[@${QTY}]*2`)
    const [chip] = chips(el)
    expect(chip?.classList.contains('is-open')).toBe(false)
    expect(chip?.getAttribute('contenteditable')).toBe('false')
    expect(chip?.querySelector(':scope > .formula-field-mark .inline-link')).toBeNull()
    expect(beforeCaret(el)).toBe('=[@Qty]')
  })

  it('a key typed in it leaves the text as typed, the caret where it was typed', () => {
    const el = formulaRow(`=[@${PRICE}]`)
    const chip = present(chips(el)[0])
    openFieldChip(el, chip)
    const lead = present(chip.querySelector('.formula-field-mark')?.firstChild) as Text
    lead.data = '[@Q'
    window.getSelection()?.collapse(lead, 3)
    repairFieldChips(el)
    expect(chips(el)).toHaveLength(0)
    expect(serializeEditorDOM(el)).toBe(`=[@Q${PRICE}]`)
    expect(beforeCaret(el)).toBe('=[@Q')
  })
})

describe('closing', () => {
  it('Esc closes it as it stood, the caret after it; Enter with the picker shut does the same', () => {
    const el = formulaRow(`=[@${PRICE}]*2`)
    openFieldChip(el, present(chips(el)[0]))
    const esc = keys('Escape')
    expect(fieldChipOpenKeyDown(el, esc)).toBe(true)
    expect(esc.preventDefault).toHaveBeenCalled()
    expect(openFieldChipIn(el)).toBeNull()
    expect(beforeCaret(el)).toBe('=[@X10]')
    expect(serializeEditorDOM(el)).toBe(`=[@${PRICE}]*2`)
    openFieldChip(el, present(chips(el)[0]))
    expect(fieldChipKeyDown(el, keys('Enter'))).toBe(true)
    expect(openFieldChipIn(el)).toBeNull()
    expect(beforeCaret(el)).toBe('=[@X10]')
  })

  it('closes as the caret steps onto its edge or leaves it', () => {
    const el = formulaRow(`=[@${PRICE}]*2`)
    const chip = present(chips(el)[0])
    openFieldChip(el, chip)
    const close = present(chip.querySelector('.formula-field-mark:last-child')?.firstChild) as Text
    window.getSelection()?.collapse(close, 1)
    followFieldSelection(el)
    expect(openFieldChipIn(el)).toBeNull()
    expect(beforeCaret(el)).toBe('=[@X10]')
    openFieldChip(el, present(chips(el)[0]))
    window.getSelection()?.collapse(present(el.lastChild), 0)
    followFieldSelection(el)
    expect(openFieldChipIn(el)).toBeNull()
  })
})

describe('opening by the keys and the pointer', () => {
  it('Enter opens a chip a selection holds alone, and no other selection', () => {
    const el = formulaRow(`=[@${PRICE}]*2`)
    const chip = present(chips(el)[0])
    const range = document.createRange()
    range.setStartBefore(chip)
    range.setEndAfter(chip)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    expect(fieldChipOpenKeyDown(el, keys('Enter', { shiftKey: true }))).toBe(false)
    expect(fieldChipOpenKeyDown(el, keys('Enter'))).toBe(true)
    expect(openFieldChipIn(el)).toBe(chip)
    fieldChipOpenKeyDown(el, keys('Escape'))
    range.setStart(present(el.firstChild), 0)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    expect(fieldChipOpenKeyDown(el, keys('Enter'))).toBe(false)
    expect(openFieldChipIn(el)).toBeNull()
  })

  it('a double press anywhere on a chip opens it; a single press selects it, the editor focused (#1642)', () => {
    const el = formulaRow(`=PARENT[@${PRICE}]`)
    const stop = fieldChipPresses(el)
    const chip = present(chips(el)[0])
    const owner = present(chip.querySelector('.formula-field-of'))
    const once = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1, button: 0 })
    owner.dispatchEvent(once)
    expect(once.defaultPrevented).toBe(true)
    expect(openFieldChipIn(el)).toBeNull()
    expect(chip.dataset['selected']).toBe('true')
    expect(document.activeElement).toBe(el)
    expect(beforeCaret(el)).toBe('=PARENT[@X10]')
    const twice = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 2, button: 0 })
    owner.dispatchEvent(twice)
    expect(twice.defaultPrevented).toBe(true)
    expect(openFieldChipIn(el)).toBe(chip)
    expect(chip.hasAttribute('data-selected')).toBe(false)
    expect(beforeCaret(el)).toBe('=PARENT[@')
    stop()
  })
})

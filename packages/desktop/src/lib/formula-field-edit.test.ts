// A formula's references kept as chips while it is edited (backlog #1562,
// docs/plans/formula-field-chips.md steps 4 and 5): the repair after an input
// or a pick, and the keys beside a chip.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatOrgLink, present } from '@aleph/shared'
import { serializeEditorDOM, setCursorAt, setCursorBesideChip, setEditorContent } from './editor-dom.js'
import { fieldChipKeyDown, repairFieldChips } from './formula-field-edit.js'
import { openChip } from './inline-formula-edit.js'
import { INSERT_EVENT, type InsertDetail } from './insert-link.js'

const PRICE_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a01'
const LIST_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a04'
const PRICE = formatOrgLink(PRICE_ID, 'X10')
const ZWSP_RE = /\u200B/gu

afterEach(() => {
  document.body.replaceChildren()
})

/** An editor in a formula row's cell, attached, holding `nodes` as they are. */
function formulaHost(...nodes: Array<Node | string>): HTMLDivElement {
  const cell = document.createElement('div')
  cell.className = 'block-title-cell is-formula'
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  el.append(...nodes)
  cell.appendChild(el)
  document.body.appendChild(cell)
  return el
}

function rowHost(content: string): HTMLDivElement {
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  document.body.appendChild(el)
  setEditorContent(el, content)
  return el
}

function pill(id: string, label: string): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = 'inline-link'
  span.setAttribute('contenteditable', 'false')
  span.dataset['linkId'] = id
  span.textContent = label
  return span
}

/** The caret at the end of `el`. */
function caretAtEnd(el: HTMLElement): void {
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  window.getSelection()?.removeAllRanges()
  window.getSelection()?.addRange(range)
}

/** The text before the caret in `el`, zero-width spaces left out. */
function beforeCaret(el: HTMLElement): string {
  const sel = present(window.getSelection())
  const range = sel.getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(el)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().replace(ZWSP_RE, '')
}

const chips = (el: Element) => Array.from(el.querySelectorAll<HTMLElement>('.formula-field'))

describe('repairFieldChips', () => {
  it('turns a reference typed as text and a pill into one chip, the caret after it', () => {
    const el = formulaHost('=[@', pill(PRICE_ID, 'X10'), ']')
    caretAtEnd(el)
    repairFieldChips(el)
    expect(chips(el).map((c) => c.dataset['fieldOf'])).toEqual(['this'])
    expect(beforeCaret(el)).toBe('=[@X10]')
    expect(serializeEditorDOM(el)).toBe(`=[@${PRICE}]`)
  })

  it('does the same for a pick’s shape: `[` typed, then `@`, the pill and `]` put in', () => {
    const el = formulaHost('=2*[')
    el.append('@', pill(PRICE_ID, 'X10'), ']')
    caretAtEnd(el)
    repairFieldChips(el)
    expect(chips(el)).toHaveLength(1)
    expect(beforeCaret(el)).toBe('=2*[@X10]')
  })

  it('makes a list’s pill, `[`, a pill and `]` one list chip', () => {
    const el = formulaHost('=SUM(', pill(LIST_ID, 'invoice'), '[', pill(PRICE_ID, 'X10'), '])')
    repairFieldChips(el)
    expect(chips(el).map((c) => c.dataset['fieldOf'])).toEqual(['list'])
    expect(present(chips(el)[0]).querySelector('.formula-field-of .inline-link')?.textContent).toBe('invoice')
  })

  it('turns a chip back to text and pills once its reference stops being one', () => {
    const el = formulaHost()
    setEditorContent(el, `=SUM(CHILDREN[${PRICE}])`)
    present(el.querySelector('.formula-field-of')).textContent = 'xCHILDREN'
    repairFieldChips(el)
    expect(chips(el)).toHaveLength(0)
    expect(el.querySelector('.inline-link')?.textContent).toBe('X10')
    expect(serializeEditorDOM(el)).toBe(`=SUM(xCHILDREN[${PRICE}])`)
  })

  it('leaves a scope whose chips match its text as it is', () => {
    const el = formulaHost()
    setEditorContent(el, `=[@${PRICE}]*2`)
    const nodes = Array.from(el.childNodes)
    repairFieldChips(el)
    expect(Array.from(el.childNodes)).toEqual(nodes)
  })

  it('repairs the body of a sentence’s open formula, and leaves the row around it', () => {
    const el = rowHost('a {=1} b')
    const head = present(el.firstChild)
    openChip(el, present(el.querySelector<HTMLElement>('.inline-formula')), 'end')
    const body = present(el.querySelector<HTMLElement>('.formula-body'))
    body.append('+[@', pill(PRICE_ID, 'X10'), ']')
    caretAtEnd(body)
    repairFieldChips(el)
    expect(chips(body)).toHaveLength(1)
    expect(el.firstChild).toBe(head)
    expect(beforeCaret(body)).toBe('1+[@X10]')
  })

  it('keeps a pill’s faint value across a draw, outside a chip, and draws none inside one', () => {
    const el = formulaHost('=', pill(LIST_ID, 'invoice'), '+[@', pill(PRICE_ID, 'X10'), ']')
    for (const link of el.querySelectorAll<HTMLElement>('.inline-link')) link.dataset['formulaValue'] = '12'
    repairFieldChips(el)
    expect(chips(el)).toHaveLength(1)
    expect(el.querySelector<HTMLElement>(`:scope > .inline-link[data-link-id="${LIST_ID}"]`)?.dataset['formulaValue']).toBe('12')
    expect(present(chips(el)[0]).querySelector('[data-formula-value]')).toBeNull()
  })
})

/** A keydown's keys. */
function key(name: string, mods: Partial<Record<'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey', boolean>> = {}) {
  return { key: name, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...mods, preventDefault: vi.fn() }
}

/** The inserts `el` is sent while `run` runs. */
function insertsDuring(el: HTMLElement, run: () => void): InsertDetail[] {
  const seen: InsertDetail[] = []
  const take = (e: Event) => seen.push((e as CustomEvent<InsertDetail>).detail)
  el.addEventListener(INSERT_EVENT, take)
  run()
  el.removeEventListener(INSERT_EVENT, take)
  return seen
}

describe('fieldChipKeyDown', () => {
  const CHIP = '[@X10]'

  function withChip(): { el: HTMLDivElement; chip: HTMLElement } {
    const el = formulaHost()
    setEditorContent(el, `=[@${PRICE}]*2`)
    return { el, chip: present(chips(el)[0]) }
  }

  it('← and → against the chip select it, the caret where it stood (#1642)', () => {
    const { el, chip } = withChip()
    setCursorBesideChip(chip, 'right')
    const left = key('ArrowLeft')
    expect(fieldChipKeyDown(el, left)).toBe(true)
    expect(left.preventDefault).toHaveBeenCalled()
    expect(chip.dataset['selected']).toBe('true')
    expect(beforeCaret(el)).toBe(`=${CHIP}`)
    chip.removeAttribute('data-selected')
    setCursorBesideChip(chip, 'left')
    expect(fieldChipKeyDown(el, key('ArrowRight'))).toBe(true)
    expect(chip.dataset['selected']).toBe('true')
    expect(beforeCaret(el)).toBe('=')
  })

  it('Backspace after the chip and Delete before it send one insert over its whole text', () => {
    const { el, chip } = withChip()
    setCursorBesideChip(chip, 'right')
    expect(insertsDuring(el, () => fieldChipKeyDown(el, key('Backspace')))).toEqual([{ content: '', from: 1, to: 1 + CHIP.length }])
    setCursorBesideChip(chip, 'left')
    expect(insertsDuring(el, () => fieldChipKeyDown(el, key('Delete')))).toEqual([{ content: '', from: 1, to: 1 + CHIP.length }])
  })

  it('takes no key with Shift held, with a selection, with text between the caret and the chip, or on the far side', () => {
    const { el, chip } = withChip()
    setCursorBesideChip(chip, 'right')
    expect(fieldChipKeyDown(el, key('ArrowLeft', { shiftKey: true }))).toBe(false)
    expect(fieldChipKeyDown(el, key('ArrowLeft', { altKey: true }))).toBe(false)
    expect(fieldChipKeyDown(el, key('ArrowRight'))).toBe(false)
    setCursorAt(el, 1 + CHIP.length + 1)
    expect(fieldChipKeyDown(el, key('Backspace'))).toBe(false)
    const range = document.createRange()
    range.setStartBefore(chip)
    range.setEndAfter(chip)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    expect(fieldChipKeyDown(el, key('Backspace'))).toBe(false)
  })

  it('in a sentence’s open formula, acts on the body’s chip', () => {
    const el = rowHost(`a {=1+[@${PRICE}]} b`)
    openChip(el, present(el.querySelector<HTMLElement>('.inline-formula')), 'end')
    const chip = present(chips(el)[0])
    setCursorBesideChip(chip, 'right')
    expect(fieldChipKeyDown(el, key('ArrowLeft'))).toBe(true)
    expect(chip.dataset['selected']).toBe('true')
  })
})

// A reference's chip selected whole, as an image's chip is (backlog #1642):
// a further arrow puts the caret past it, Enter opens it, Backspace and
// Delete remove it in one insert, Esc and any other key step out, and the
// caret leaving its side clears it.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatOrgLink, present } from '@aleph/shared'
import { setCursorAt, setCursorBesideChip, setEditorContent } from './editor-dom.js'
import { fieldChipKeyDown } from './formula-field-edit.js'
import { fieldChipOpenKeyDown, openFieldChipIn } from './formula-field-open.js'
import { followSelectedFieldChip, selectedFieldChipIn, selectedFieldChipKeyDown } from './formula-field-select.js'
import { INSERT_EVENT, type InsertDetail } from './insert-link.js'

const PRICE = formatOrgLink('0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a01', 'X10')
const CHIP = '[@X10]'
const ZWSP_RE = /\u200B/gu

afterEach(() => {
  document.body.replaceChildren()
})

/** A formula row's editor holding `=[@X10]*2`, the chip selected by ← from its right. */
function selected(): { el: HTMLDivElement; chip: HTMLElement } {
  const cell = document.createElement('div')
  cell.className = 'block-title-cell is-formula'
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  el.tabIndex = 0
  cell.appendChild(el)
  document.body.appendChild(cell)
  setEditorContent(el, `=[@${PRICE}]*2`)
  const chip = present(el.querySelector<HTMLElement>('.formula-field'))
  setCursorBesideChip(chip, 'right')
  expect(fieldChipKeyDown(el, keys('ArrowLeft'))).toBe(true)
  expect(selectedFieldChipIn(el)).toBe(chip)
  return { el, chip }
}

function keys(key: string, mods: Partial<Record<'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey', boolean>> = {}) {
  return { key, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, preventDefault: vi.fn(), ...mods }
}

function beforeCaret(el: HTMLElement): string {
  const range = present(window.getSelection()).getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(el)
  before.setEnd(range.startContainer, range.startOffset)
  return before.toString().replace(ZWSP_RE, '')
}

function insertsDuring(el: HTMLElement, fn: () => void): InsertDetail[] {
  const seen: InsertDetail[] = []
  const on = (e: Event) => seen.push((e as CustomEvent<InsertDetail>).detail)
  el.addEventListener(INSERT_EVENT, on)
  fn()
  el.removeEventListener(INSERT_EVENT, on)
  return seen
}

describe('a selected chip’s keys', () => {
  it('a further ← puts the caret before it, → after it, and the chip steps out', () => {
    const { el, chip } = selected()
    expect(fieldChipOpenKeyDown(el, keys('ArrowLeft'))).toBe(true)
    expect(selectedFieldChipIn(el)).toBeNull()
    expect(beforeCaret(el)).toBe('=')
    expect(fieldChipKeyDown(el, keys('ArrowRight'))).toBe(true)
    expect(selectedFieldChipIn(el)).toBe(chip)
    expect(fieldChipOpenKeyDown(el, keys('ArrowRight'))).toBe(true)
    expect(beforeCaret(el)).toBe(`=${CHIP}`)
    expect(selectedFieldChipIn(el)).toBeNull()
  })

  it('Enter opens it in place, the caret after its opening bracket', () => {
    const { el, chip } = selected()
    const enter = keys('Enter')
    expect(fieldChipOpenKeyDown(el, enter)).toBe(true)
    expect(enter.preventDefault).toHaveBeenCalled()
    expect(openFieldChipIn(el)).toBe(chip)
    expect(selectedFieldChipIn(el)).toBeNull()
    expect(beforeCaret(el)).toBe('=[@')
  })

  it('Backspace and Delete send one insert over its whole text', () => {
    const { el } = selected()
    expect(insertsDuring(el, () => fieldChipOpenKeyDown(el, keys('Backspace')))).toEqual([{ content: '', from: 1, to: 1 + CHIP.length }])
    expect(selectedFieldChipIn(el)).toBeNull()
    const again = selected()
    expect(insertsDuring(again.el, () => fieldChipOpenKeyDown(again.el, keys('Delete')))).toEqual([{ content: '', from: 1, to: 1 + CHIP.length }])
  })

  it('Esc steps out, the caret after it; a letter steps out and is left to the editor; a modifier alone leaves it selected', () => {
    const { el, chip } = selected()
    expect(selectedFieldChipKeyDown(el, keys('Shift'), vi.fn())).toBe(false)
    expect(selectedFieldChipIn(el)).toBe(chip)
    expect(fieldChipOpenKeyDown(el, keys('Escape'))).toBe(true)
    expect(selectedFieldChipIn(el)).toBeNull()
    expect(beforeCaret(el)).toBe(`=${CHIP}`)
    setCursorBesideChip(chip, 'right')
    fieldChipKeyDown(el, keys('ArrowLeft'))
    const letter = keys('x')
    expect(fieldChipOpenKeyDown(el, letter)).toBe(false)
    expect(letter.preventDefault).not.toHaveBeenCalled()
    expect(selectedFieldChipIn(el)).toBeNull()
  })

  it('clears once the caret leaves its side, and holds while the caret stands beside it', () => {
    const { el, chip } = selected()
    followSelectedFieldChip(el)
    expect(selectedFieldChipIn(el)).toBe(chip)
    setCursorBesideChip(chip, 'left')
    followSelectedFieldChip(el)
    expect(selectedFieldChipIn(el)).toBe(chip)
    setCursorAt(el, 1 + CHIP.length + 1)
    followSelectedFieldChip(el)
    expect(selectedFieldChipIn(el)).toBeNull()
  })
})

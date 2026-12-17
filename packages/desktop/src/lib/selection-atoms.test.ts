import { afterEach, describe, expect, it } from 'vitest'
import { atomsInRange, markSelectionAtoms } from './selection-atoms.js'
import { present } from '@aleph/shared'

// A row's editor: text, a chip, text, a link, text.
function editor(): HTMLElement {
  const el = document.createElement('div')
  el.contentEditable = 'true'
  el.innerHTML =
    'Went to the <span class="file-chip" contenteditable="false"><span class="file-chip-label">beach.png</span></span>' +
    ' with <span class="inline-link" contenteditable="false">Plain node</span> today'
  document.body.append(el)
  return el
}

function range(start: [Node, number], end: [Node, number]): Range {
  const r = document.createRange()
  r.setStart(...start)
  r.setEnd(...end)
  return r
}

afterEach(() => { document.body.replaceChildren() })

describe('atomsInRange', () => {
  it('covers a formula’s reference chip once, and no pill inside it (backlog #1562)', () => {
    const el = document.createElement('div')
    el.innerHTML =
      '=<span class="formula-field" contenteditable="false" data-field-of="this"><span class="formula-field-mark">[@</span>' +
      '<span class="inline-link" contenteditable="false" data-link-id="a">X10</span><span class="formula-field-mark">]</span></span>*2'
    document.body.append(el)
    const r = document.createRange()
    r.selectNodeContents(el)
    expect(atomsInRange(r).map(a => a.className)).toEqual(['formula-field'])
  })

  /** A sentence's formula holding a pill, open or closed. */
  function sentence(open: boolean): HTMLElement {
    const el = document.createElement('div')
    el.innerHTML =
      'we have <span class="inline-formula" contenteditable="false"><span class="formula-mark" contenteditable="false">{=</span>' +
      '<span class="formula-body"><span class="inline-link" contenteditable="false" data-link-id="a">Isto</span>*2</span>' +
      '<span class="formula-mark" contenteditable="false">}</span></span> left'
    if (open) present(el.querySelector('.inline-formula')).classList.add('is-open')
    document.body.append(el)
    return el
  }

  it('covers a closed sentence formula once, and no pill inside it (backlog #1653)', () => {
    const r = document.createRange()
    r.selectNodeContents(sentence(false))
    expect(atomsInRange(r).map(a => a.className)).toEqual(['inline-formula'])
  })

  it('an open one’s pill takes its own band', () => {
    const r = document.createRange()
    r.selectNodeContents(sentence(true))
    expect(atomsInRange(r).map(a => a.className)).toEqual(['inline-formula is-open', 'inline-link'])
  })

  it('covers every atom of a whole-row selection', () => {
    const el = editor()
    const r = document.createRange()
    r.selectNodeContents(el)
    expect(atomsInRange(r).map(a => a.className)).toEqual(['file-chip', 'inline-link'])
  })

  it('leaves out an atom the range only touches', () => {
    const el = editor()
    // From the start to just before the chip.
    const r = range([el, 0], [el, 1])
    expect(atomsInRange(r)).toEqual([])
  })

  it('leaves out the atom the selection is inside', () => {
    const el = editor()
    const label = present(present(el.querySelector('.file-chip-label')).firstChild)
    expect(atomsInRange(range([label, 0], [label, 5]))).toEqual([])
  })

  it('covers nothing with a caret', () => {
    const el = editor()
    expect(atomsInRange(range([el, 1], [el, 1]))).toEqual([])
  })
})

describe('markSelectionAtoms', () => {
  it('marks what the selection covers and unmarks what it left', () => {
    const el = editor()
    const marked = new Set<HTMLElement>()
    const selection = present(document.getSelection())
    selection.selectAllChildren(el)
    markSelectionAtoms(selection, marked)
    const chip = present(el.querySelector('.file-chip'))
    const link = present(el.querySelector('.inline-link'))
    expect(chip.getAttribute('data-in-selection')).toBe('')
    expect(link.getAttribute('data-in-selection')).toBe('')

    // Shrunk to the text before the link: the link is out.
    selection.setBaseAndExtent(el, 0, el, 3)
    markSelectionAtoms(selection, marked)
    expect(chip.hasAttribute('data-in-selection')).toBe(true)
    expect(link.hasAttribute('data-in-selection')).toBe(false)

    selection.removeAllRanges()
    markSelectionAtoms(selection, marked)
    expect(chip.hasAttribute('data-in-selection')).toBe(false)
    expect(marked.size).toBe(0)
  })
})

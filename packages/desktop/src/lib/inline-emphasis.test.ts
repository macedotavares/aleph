// Inline emphasis in the row editor (E1, docs/plans/inline-emphasis.md):
// drawn from the file's Org markup as runs, read back whatever the browser
// did to them, and made from a typed closing marker or the shortcuts.

import { afterEach, describe, expect, it } from 'vitest'
import {
  renderEditorHtml,
  repairInlineCode,
  serializeEditorDOM,
  setCursorAt,
  setEditorContent,
  toggleEmphasis,
} from './editor-dom.js'
import { contentToPlainText, contentToVisibleText, joinContent } from './render-links.js'

const PILL = '[[id:00000000-0000-0000-0000-0000000000a1][Ana]]'

function editor(content: string): HTMLDivElement {
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  document.body.appendChild(el)
  setEditorContent(el, content)
  return el
}

afterEach(() => {
  document.body.replaceChildren()
})

function select(el: HTMLElement, from: number, to: number): void {
  setCursorAt(el, from)
  const start = getSelection()!.getRangeAt(0)
  setCursorAt(el, to)
  const end = getSelection()!.getRangeAt(0)
  const range = document.createRange()
  range.setStart(start.startContainer, start.startOffset)
  range.setEnd(end.startContainer, end.startOffset)
  getSelection()!.removeAllRanges()
  getSelection()!.addRange(range)
}

/** Type `ch` at the caret as the browser would, then repair as the editor does. */
function type(el: HTMLElement, ch: string): void {
  const sel = getSelection()!
  const range = sel.getRangeAt(0)
  let node = range.startContainer
  let offset = range.startOffset
  if (node.nodeType !== Node.TEXT_NODE) {
    const t = document.createTextNode('')
    node.insertBefore(t, node.childNodes[offset] ?? null)
    node = t
    offset = 0
  }
  const text = node as Text
  text.insertData(offset, ch)
  const after = document.createRange()
  after.setStart(text, offset + ch.length)
  after.collapse(true)
  sel.removeAllRanges()
  sel.addRange(after)
  repairInlineCode(el, { event: new InputEvent('input', { inputType: 'insertText', data: ch }) })
}

describe('drawing emphasis', () => {
  it('draws runs, nested and around a pill, and writes them back', () => {
    const html = renderEditorHtml('a *bold /both/* and +gone+')
    expect(html).toBe(
      'a <span class="em em-bold" data-em="bold">bold </span>' +
        '<span class="em em-bold em-italic" data-em="bold italic">both</span>' +
        ' and <span class="em em-strike" data-em="strike">gone</span>',
    )
    const el = editor('a *bold /both/* and +gone+')
    expect(el.innerHTML).toBe(html)
    expect(serializeEditorDOM(el)).toBe('a *bold /both/* and +gone+')
    const withPill = editor(`*see ${PILL}*`)
    expect(withPill.querySelector('.em-bold .inline-link')).not.toBeNull()
    expect(serializeEditorDOM(withPill)).toBe(`*see ${PILL}*`)
  })

  it('reads as plain text, and counts no markers', () => {
    expect(contentToPlainText('a *bold* _u_')).toBe('a bold u')
    expect(contentToVisibleText('a *bold* _u_')).toBe('a bold u')
  })

  it('merges rows without losing it', () => {
    expect(joinContent('a *b*', 'c')).toBe('a *b*​c')
  })
})

describe('the browser’s changes, read back', () => {
  it('flattens a run nested in a run, and merges two of one style', () => {
    const el = editor('x')
    el.innerHTML =
      '<span class="em em-bold" data-em="bold">a<span class="em em-italic" data-em="italic">b</span></span>' +
      '<span class="em em-bold" data-em="bold">c</span>'
    // Italic inside a word, as Org reads it, needs its escapes.
    expect(serializeEditorDOM(el)).toBe('*a\u200b/b/\u200bc*')
    setCursorAt(el, 3)
    expect(repairInlineCode(el)).toBe(true)
    expect(el.innerHTML).toBe(
      '<span class="em em-bold" data-em="bold">a</span>' +
        '<span class="em em-bold em-italic" data-em="bold italic">b</span>' +
        '<span class="em em-bold" data-em="bold">c</span>',
    )
  })

  it('drops a run left empty', () => {
    const el = editor('a *b* c')
    el.querySelector('.em')!.textContent = ''
    setCursorAt(el, 2)
    repairInlineCode(el)
    expect(el.querySelector('.em')).toBeNull()
    expect(serializeEditorDOM(el)).toBe('a  c')
  })
})

describe('typing a closing marker', () => {
  it('styles the span and leaves the caret outside it', () => {
    const el = editor('see *bold')
    setCursorAt(el, 9)
    type(el, '*')
    expect(serializeEditorDOM(el)).toBe('see *bold*')
    expect(el.querySelector('.em-bold')!.textContent).toBe('bold')
    type(el, ' ')
    type(el, 'x')
    expect(serializeEditorDOM(el)).toBe('see *bold* x')
  })

  it('leaves a marker Org wouldn’t close as text', () => {
    const el = editor('2*3')
    setCursorAt(el, 3)
    type(el, '*')
    expect(el.querySelector('.em')).toBeNull()
  })
})

describe('the shortcuts', () => {
  it('style a selection, and unstyle it when all of it is styled', () => {
    const el = editor('make this bold')
    select(el, 5, 9)
    expect(toggleEmphasis(el, 'bold')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('make *this* bold')
    select(el, 5, 9)
    expect(toggleEmphasis(el, 'bold')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('make this bold')
  })

  it('keep a selection’s edge spaces as they were, and style a pill', () => {
    const el = editor(`hi ${PILL} there`)
    select(el, 2, 7)
    toggleEmphasis(el, 'italic')
    expect(serializeEditorDOM(el)).toBe(`hi /${PILL}/ there`)
  })

  it('set the style for what is typed next', () => {
    const el = editor('plain ')
    setCursorAt(el, 6)
    expect(toggleEmphasis(el, 'bold')).toBe('changed')
    type(el, 'b')
    expect(serializeEditorDOM(el)).toBe('plain *b*')
    expect(toggleEmphasis(el, 'bold')).toBe('changed')
    type(el, 'c')
    expect(serializeEditorDOM(el)).toBe('plain *b*​c')
  })

  it('refuse a selection of spaces', () => {
    const el = editor('a   b')
    select(el, 1, 4)
    expect(toggleEmphasis(el, 'bold')).toBe('refused')
  })
})

// Inline emphasis in the row editor (E1, docs/plans/inline-emphasis.md):
// drawn from the file's Org markup as runs, read back whatever the browser
// did to them, and made from a typed closing marker or the shortcuts.

import { afterEach, describe, expect, it } from 'vitest'
import {
  clearFormatting,
  renderEditorHtml,
  selectedText,
  selectionStyles,
  repairInlineCode,
  serializeEditorDOM,
  setCursorAt,
  setEditorContent,
  toggleEmphasis,
} from './editor-dom.js'
import { contentToPlainText, contentToVisibleText, joinContent, textToContent } from './render-links.js'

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

// Highlight, `==text==`, and the selection toolbar's helpers
// (docs/plans/selection-toolbar.md).
describe('highlight', () => {
  it('draws `==text==` as a run and writes it back', () => {
    const el = editor('a ==marked== b')
    expect(el.querySelector('.em-highlight')!.textContent).toBe('marked')
    expect(serializeEditorDOM(el)).toBe('a ==marked== b')
    expect(contentToPlainText('a ==marked== b')).toBe('a marked b')
  })

  it('styles a span when its second closing `=` is typed', () => {
    // Typed, so text: read from the file, `==this=` would be verbatim.
    const el = editor(textToContent('see ==this='))
    setCursorAt(el, 11)
    type(el, '=')
    expect(serializeEditorDOM(el)).toBe('see ==this==')
    expect(el.querySelector('.em-highlight')!.textContent).toBe('this')
  })

  it('takes Cmd+Shift+H on a selection, and splits around a pill in the file', () => {
    const el = editor(`ask ${PILL} now`)
    select(el, 0, 11)
    expect(toggleEmphasis(el, 'highlight')).toBe('changed')
    // The pill sits between highlighted text: it shows highlighted, and the
    // file leaves it out so Emacs still opens it.
    expect(el.querySelector('.em-highlight .inline-link')).not.toBeNull()
    expect(serializeEditorDOM(el)).toBe(`==ask== ${PILL} ==now==`)
    expect(selectionStyles(el)!.em).toEqual(['highlight'])
    expect(toggleEmphasis(el, 'highlight')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe(`ask ${PILL} now`)
  })

  it('leaves out a pill at a highlight’s edge, and judges by the text', () => {
    const el = editor(`${PILL} now`)
    select(el, 0, 7)
    expect(toggleEmphasis(el, 'highlight')).toBe('changed')
    expect(el.querySelector('.em-highlight .inline-link')).toBeNull()
    expect(serializeEditorDOM(el)).toBe(`${PILL} ==now==`)
    // The text is all highlighted, so the same key takes it off.
    select(el, 0, 7)
    expect(selectionStyles(el)!.em).toEqual(['highlight'])
    expect(toggleEmphasis(el, 'highlight')).toBe('changed')
    expect(serializeEditorDOM(el)).toBe(`${PILL} now`)
  })

  it('refuses a pill alone', () => {
    const el = editor(`a ${PILL} b`)
    select(el, 2, 5)
    expect(toggleEmphasis(el, 'highlight')).toBe('refused')
  })
})

describe('clear formatting', () => {
  it('takes every style and code off the selection, and keeps the pills', () => {
    const el = editor(`*bold* /it/ ~code~ ==hi== ${PILL} plain`)
    select(el, 0, contentToVisibleText(`*bold* /it/ ~code~ ==hi== ${PILL}`).length)
    expect(clearFormatting(el)).toBe('changed')
    expect(serializeEditorDOM(el)).toBe(`bold it code hi ${PILL} plain`)
  })

  it('clears only what is selected', () => {
    const el = editor('*bold words*')
    select(el, 5, 10)
    expect(clearFormatting(el)).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('*bold* words')
  })

  it('refuses where there is nothing to clear, or no selection', () => {
    const el = editor('plain *b*')
    select(el, 0, 5)
    expect(clearFormatting(el)).toBe('refused')
    setCursorAt(el, 7)
    expect(clearFormatting(el)).toBe('refused')
  })
})

describe('the selection’s styles', () => {
  it('names the styles on all of it, its edge spaces aside, and code', () => {
    const el = editor('a *bold /both/* ~x~')
    select(el, 2, 11)
    expect(selectionStyles(el)).toEqual({ em: ['bold'], code: false })
    select(el, 7, 11)
    expect(selectionStyles(el)).toEqual({ em: ['bold', 'italic'], code: false })
    select(el, 13, 14)
    expect(selectionStyles(el)).toEqual({ em: [], code: true })
    setCursorAt(el, 3)
    expect(selectionStyles(el)).toBeNull()
  })

  it('reads the selected text as it shows', () => {
    const el = editor(`run ~npm i~ for ${PILL}`)
    select(el, 0, contentToVisibleText(`run ~npm i~ for ${PILL}`).length)
    expect(selectedText(el)).toBe('run npm i for Ana')
  })
})

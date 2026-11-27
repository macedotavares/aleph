// Inline code in the row editor (C2, docs/plans/code-and-type.md): drawn
// from the file's `~code~`, read back in text order whatever the browser did
// to the hidden marks, and made from backticks or Cmd+E.

import { afterEach, describe, expect, it } from 'vitest'
import {
  anchorComposition,
  caretInInlineCode,
  getCursorOffset,
  releaseCompositionAnchors,
  renderEditorHtml,
  repairInlineCode,
  serializeEditorDOM,
  setCursorAt,
  setEditorContent,
  splitAtCursor,
  stepOverCodeMark,
  toggleInlineCode,
} from './editor-dom.js'
import { contentToPlainText, contentToVisibleText, joinContent, renderLinksHTML, textToContent } from './render-links.js'

const Z = '​'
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

function caretAt(node: Node, offset: number): void {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  getSelection()!.removeAllRanges()
  getSelection()!.addRange(range)
}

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

const code = (el: HTMLElement) => el.querySelector('code.inline-code')!
const marks = (el: HTMLElement) => el.querySelectorAll('.code-mark')

describe('drawing inline code', () => {
  it('draws ~code~ between two hidden backticks, on both seed paths', () => {
    const html = renderEditorHtml('run ~npm install~ now')
    expect(html).toBe('run <code class="inline-code"><span class="code-mark">`</span>npm install<span class="code-mark">`</span></code> now')
    const el = editor('run ~npm install~ now')
    expect(el.innerHTML).toBe(html)
    expect(el.textContent).toBe('run `npm install` now')
    expect(serializeEditorDOM(el)).toBe('run ~npm install~ now')
  })

  it('keeps =verbatim= as Emacs wrote it', () => {
    const el = editor('a =v= b')
    expect(code(el).getAttribute('data-mark')).toBe('=')
    expect(serializeEditorDOM(el)).toBe('a =v= b')
  })

  it('reads the writer’s escapes and writes them again', () => {
    const content = `foo${Z}~bar~${Z}s and ~${Z}x~`
    const el = editor(content)
    expect(el.textContent).toBe('foo`bar`s and ~x~')
    expect(serializeEditorDOM(el)).toBe(content)
  })

  it('reads a row typed before C2 with backticks as code, and saves it as ~code~', () => {
    const el = editor('merging things one `code`')
    expect(code(el).textContent).toBe('`code`')
    expect(serializeEditorDOM(el)).toBe('merging things one ~code~')
  })

  it('draws code beside a pill, and never inside one', () => {
    const el = editor(`${PILL} ~x~`)
    expect(el.querySelector('.inline-link')!.textContent).toBe('Ana')
    expect(serializeEditorDOM(el)).toBe(`${PILL} ~x~`)
    expect(renderLinksHTML(`${PILL} ~x~`)).toContain('<code class="inline-code">')
  })
})

describe('the text a row is measured by', () => {
  it('counts the marks for the caret, and leaves them out of plain text', () => {
    expect(contentToVisibleText(`a ~b~ ${PILL}`)).toBe('a `b` Ana')
    expect(contentToPlainText(`a ~b~ ${PILL}`)).toBe('a b Ana')
  })

  it('joins two rows without losing a code span at the seam', () => {
    expect(joinContent('a ~b~', 'c')).toBe(`a ~b~${Z}c`)
    expect(joinContent('a', '~b~')).toBe(`a${Z}~b~`)
    expect(joinContent('a ', 'b')).toBe('a b')
  })

  it('reads pasted text as typed: backticks make code, Org markers stay text', () => {
    expect(textToContent('run `npm` and ~x~')).toBe(`run ~npm~ and ~${Z}x~`)
  })
})

describe('repairing after an input', () => {
  it('moves a character typed into the closing mark after the code', () => {
    const el = editor('a ~npm~')
    const close = marks(el)[1]!.firstChild!
    close.textContent = '`X'
    caretAt(close, 2)
    expect(repairInlineCode(el)).toBe(true)
    expect(code(el).textContent).toBe('`npm`')
    expect(el.textContent).toBe('a `npm`X')
    expect(getCursorOffset(el)).toBe(8)
    expect(serializeEditorDOM(el)).toBe(`a ~npm~${Z}X`)
  })

  it('moves a character typed into the opening mark into the code', () => {
    const el = editor('a ~npm~')
    const open = marks(el)[0]!.firstChild!
    open.textContent = '`X'
    caretAt(open, 2)
    repairInlineCode(el)
    expect(code(el).textContent).toBe('`Xnpm`')
    expect(getCursorOffset(el)).toBe(4)
  })

  it('reads a character typed before the opening backtick as before the code', () => {
    const el = editor('~npm~')
    const open = marks(el)[0]!.firstChild!
    open.textContent = 'X`'
    caretAt(open, 1)
    repairInlineCode(el)
    expect(el.textContent).toBe('X`npm`')
    expect(getCursorOffset(el)).toBe(1)
  })

  it('puts back a mark the browser deleted, and keeps the rest of the code', () => {
    const el = editor('a ~npm~ b')
    marks(el)[1]!.remove()
    expect(serializeEditorDOM(el)).toBe('a ~npm~ b')
    repairInlineCode(el)
    expect(marks(el)).toHaveLength(2)
    expect(el.textContent).toBe('a `npm` b')
  })

  it('takes away a code span left with no text', () => {
    const el = editor('a ~n~ b')
    code(el).childNodes[1]!.textContent = ''
    caretAt(code(el).childNodes[1]!, 0)
    repairInlineCode(el)
    expect(el.querySelector('code')).toBeNull()
    expect(el.textContent).toBe('a  b')
    expect(getCursorOffset(el)).toBe(2)
  })

  it('unwraps a wrapper the browser made inside the code', () => {
    const el = editor('~npm~')
    const span = document.createElement('span')
    span.setAttribute('style', 'font-family: monospace')
    span.textContent = 'X'
    code(el).insertBefore(span, marks(el)[1]!)
    repairInlineCode(el)
    expect(code(el).querySelector('span[style]')).toBeNull()
    expect(serializeEditorDOM(el)).toBe('~npmX~')
  })

  it('makes code of text just closed in backticks, the caret after it', () => {
    const el = editor('')
    el.textContent = 'run `npm`'
    caretAt(el.firstChild!, 9)
    expect(repairInlineCode(el)).toBe(true)
    expect(code(el).textContent).toBe('`npm`')
    expect(getCursorOffset(el)).toBe(9)
    expect(caretInInlineCode(el, getCursorOffset(el))).toBe(false)
    expect(serializeEditorDOM(el)).toBe('run ~npm~')
  })

  it('changes nothing in a row already in shape', () => {
    const el = editor(`a ~npm~ b ${PILL}`)
    caretAt(el.firstChild!, 1)
    expect(repairInlineCode(el)).toBe(false)
  })
})

describe('typing the closing backtick', () => {
  const typed = (data: string | null, inputType = 'insertText') => ({ event: new InputEvent('input', { inputType, data }) })
  /** A row whose text is `text`, the caret at `caret`, as the browser leaves it after the key. */
  function afterKey(text: string, caret: number): HTMLDivElement {
    const el = editor('')
    el.textContent = text
    caretAt(el.firstChild!, caret)
    return el
  }

  it('adds a space after the code, and the caret goes after it', () => {
    const el = afterKey('run `npm`', 9)
    expect(repairInlineCode(el, typed('`'))).toBe(true)
    expect(code(el).textContent).toBe('`npm`')
    expect(el.textContent).toBe('run `npm` ')
    expect(getCursorOffset(el)).toBe(10)
    expect(caretInInlineCode(el, getCursorOffset(el))).toBe(false)
    expect(serializeEditorDOM(el)).toBe('run ~npm~ ')
  })

  it('adds no second space when one already follows the caret', () => {
    const el = afterKey('run `npm` now', 9)
    expect(repairInlineCode(el, typed('`'))).toBe(true)
    expect(el.textContent).toBe('run `npm` now')
    expect(getCursorOffset(el)).toBe(9)
    expect(serializeEditorDOM(el)).toBe('run ~npm~ now')
  })

  it('adds a space before a word that follows, so the code does not touch it', () => {
    const el = afterKey('run `npm`now', 9)
    repairInlineCode(el, typed('`'))
    expect(el.textContent).toBe('run `npm` now')
    expect(getCursorOffset(el)).toBe(10)
  })

  it('adds nothing for a paste, a composition or an input that is no backtick', () => {
    for (const opts of [typed('`', 'insertFromPaste'), typed('x'), typed(null, 'deleteContentBackward')]) {
      const el = afterKey('run `npm`', 9)
      repairInlineCode(el, opts)
      expect(el.textContent, String(opts.event.inputType)).toBe('run `npm`')
      expect(getCursorOffset(el)).toBe(9)
    }
  })

  /** What the browser leaves after the key `data` is typed at the caret. */
  function typeKey(el: HTMLElement, data: string): { event: InputEvent } {
    const sel = getSelection()!
    const node = sel.focusNode as Text
    const at = sel.focusOffset
    node.data = node.data.slice(0, at) + data + node.data.slice(at)
    caretAt(node, at + data.length)
    return typed(data)
  }

  it('swallows a space typed right after the auto-space: one space stays, the caret after it', () => {
    const el = afterKey('run `npm`', 9)
    repairInlineCode(el, typed('`'))
    expect(repairInlineCode(el, typeKey(el, ' '))).toBe(true)
    expect(el.textContent).toBe('run `npm` ')
    expect(getCursorOffset(el)).toBe(10)
    expect(serializeEditorDOM(el)).toBe('run ~npm~ ')
    // Then the word, and a space after it lands as typed.
    repairInlineCode(el, typeKey(el, 'a'))
    repairInlineCode(el, typeKey(el, ' '))
    expect(el.textContent).toBe('run `npm` a ')
  })

  it('lets the space land when a letter came first, and a second one after a swallow', () => {
    const el = afterKey('run `npm`', 9)
    repairInlineCode(el, typed('`'))
    repairInlineCode(el, typeKey(el, 'a'))
    repairInlineCode(el, typeKey(el, ' '))
    expect(el.textContent).toBe('run `npm` a ')

    const two = afterKey('run `npm`', 9)
    repairInlineCode(two, typed('`'))
    repairInlineCode(two, typeKey(two, ' '))
    repairInlineCode(two, typeKey(two, ' '))
    expect(two.textContent).toBe('run `npm`  ')
    expect(getCursorOffset(two)).toBe(11)
  })

  it('lets the space land when the caret moved away and back', async () => {
    const el = afterKey('run `npm`', 9)
    repairInlineCode(el, typed('`'))
    setCursorAt(el, 3)
    await new Promise((r) => setTimeout(r, 0))
    setCursorAt(el, 10)
    await new Promise((r) => setTimeout(r, 0))
    expect(repairInlineCode(el, typeKey(el, ' '))).toBe(false)
    expect(el.textContent).toBe('run `npm`  ')
  })

  it('keeps the code closed when Backspace takes the space', () => {
    const el = afterKey('run `npm`', 9)
    repairInlineCode(el, typed('`'))
    // The browser's Backspace takes the space the caret follows.
    const tail = code(el).nextSibling as Text
    tail.data = ''
    caretAt(tail, 0)
    repairInlineCode(el, typed(null, 'deleteContentBackward'))
    expect(code(el).textContent).toBe('`npm`')
    expect(el.textContent).toBe('run `npm`')
    expect(serializeEditorDOM(el)).toBe('run ~npm~')
  })
})

describe('Enter inside code', () => {
  it('leaves each half of the code in its row', () => {
    const el = editor('a ~npm~ b')
    caretAt(code(el).childNodes[1]!, 2)
    expect(splitAtCursor(el)).toEqual({ head: 'a ~np~', tail: '~m~ b' })
  })

  it('at the code’s edges, keeps the code whole on its side', () => {
    const el = editor('a ~npm~ b')
    setCursorAt(el, 7)
    expect(splitAtCursor(el)).toEqual({ head: 'a ~npm~', tail: ' b' })
    setCursorAt(el, 3)
    expect(splitAtCursor(el)).toEqual({ head: 'a ', tail: '~npm~ b' })
  })
})

describe('Backspace and Delete beside a mark', () => {
  it('step across it, so the key reaches the character beyond', () => {
    const el = editor('a ~npm~ b')
    // After the code: into its end.
    setCursorAt(el, 7)
    expect(stepOverCodeMark(el, 'Backspace')).toBe(true)
    expect(getCursorOffset(el)).toBe(6)
    // Inside its start: out before it.
    setCursorAt(el, 3)
    expect(stepOverCodeMark(el, 'Backspace')).toBe(true)
    expect(getCursorOffset(el)).toBe(2)
    // Before it: into its start; inside its end: out after it.
    setCursorAt(el, 2)
    expect(stepOverCodeMark(el, 'Delete')).toBe(true)
    expect(getCursorOffset(el)).toBe(3)
    setCursorAt(el, 6)
    expect(stepOverCodeMark(el, 'Delete')).toBe(true)
    expect(getCursorOffset(el)).toBe(7)
    // Anywhere else, nothing.
    setCursorAt(el, 4)
    expect(stepOverCodeMark(el, 'Backspace')).toBe(false)
  })
})

describe('Cmd+E', () => {
  it('makes a selection code, and text again', () => {
    const el = editor('run npm now')
    select(el, 4, 7)
    expect(toggleInlineCode(el)).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('run ~npm~ now')
    expect(getSelection()!.toString()).toBe('npm')
    expect(toggleInlineCode(el)).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('run npm now')
    expect(getSelection()!.toString()).toBe('npm')
  })

  it('leaves the spaces at the selection’s ends as text', () => {
    const el = editor('run npm now')
    select(el, 3, 8)
    toggleInlineCode(el)
    expect(serializeEditorDOM(el)).toBe('run ~npm~ now')
  })

  it('joins the code a selection touches into one span', () => {
    const el = editor('a ~bc~ de')
    // From inside the code to past its end.
    select(el, 4, 9)
    toggleInlineCode(el)
    expect(serializeEditorDOM(el)).toBe('a ~bc de~')
  })

  it('with the caret in code and nothing selected, makes that code text', () => {
    const el = editor('a ~npm~ b')
    setCursorAt(el, 4)
    expect(toggleInlineCode(el)).toBe('changed')
    expect(serializeEditorDOM(el)).toBe('a npm b')
    expect(getCursorOffset(el)).toBe(3)
  })

  it('refuses outside code, and a selection holding a link', () => {
    const el = editor(`a ${PILL} b`)
    setCursorAt(el, 1)
    expect(toggleInlineCode(el)).toBe('refused')
    select(el, 0, 7)
    expect(toggleInlineCode(el)).toBe('refused')
    expect(serializeEditorDOM(el)).toBe(`a ${PILL} b`)
  })
})

describe('a composition beside a mark', () => {
  it('starts on an anchor of its own, so what is composed shows, and keeps nothing of it', () => {
    const el = editor('a ~npm~ b')
    // Just after the code: the anchor goes after it, outside.
    setCursorAt(el, 7)
    anchorComposition(el)
    const after = getSelection()!.focusNode as Text
    expect(after.parentNode).toBe(el)
    expect(after.textContent).toBe(Z)
    after.textContent = `${Z}ã`
    const range = document.createRange()
    range.setStart(after, 2)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
    releaseCompositionAnchors()
    repairInlineCode(el)
    expect(el.textContent).toBe('a `npm`ã b')
    expect(getCursorOffset(el)).toBe(8)
    expect(serializeEditorDOM(el)).toBe(`a ~npm~${Z}ã b`)
  })

  it('inside the code’s start, the anchor goes in the code', () => {
    const el = editor('~npm~')
    setCursorAt(el, 1)
    anchorComposition(el)
    expect((getSelection()!.focusNode as Text).parentNode).toBe(code(el))
  })

  it('leaves a caret anywhere else where it is', () => {
    const el = editor('a ~npm~ b')
    for (const at of [2, 4, 6]) {
      setCursorAt(el, at)
      const node = getSelection()!.focusNode
      anchorComposition(el)
      expect(getSelection()!.focusNode).toBe(node)
    }
  })
})

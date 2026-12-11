import { describe, expect, it } from 'vitest'
import { applyCodeEdit, codeSelection, normalizeCode } from './code-editor-dom.js'
import { renderEditorHtml, serializeEditorDOM, setCursorAtEnd, setEditorContent } from './editor-dom.js'
import { present } from '@aleph/shared'

// A code block's editor (C3, docs/plans/code-and-type.md): one text node
// holding the code, line breaks and all, then a `<br>`.

function codeEditor(): HTMLDivElement {
  const el = document.createElement('div')
  el.setAttribute('data-code', '')
  el.contentEditable = 'true'
  document.body.appendChild(el)
  return el
}

describe('the code editor\'s DOM', () => {
  it('holds the code as text, links and backticks included, and reads it back', () => {
    const el = codeEditor()
    const code = 'a `b` [[id:x][y]] ~c~\n\n  d\n'
    setEditorContent(el, code)
    expect(el.childNodes).toHaveLength(2)
    expect(el.lastChild?.nodeName).toBe('BR')
    expect(serializeEditorDOM(el)).toBe(code)
    expect(renderEditorHtml('<a> & b', { code: true })).toBe('&lt;a&gt; &amp; b<br>')
  })

  it('puts the browser\'s edit back in shape and keeps the selection in the code', () => {
    const el = codeEditor()
    setEditorContent(el, 'one\n')
    // Text the browser put after the `<br>`, the caret after it.
    el.appendChild(document.createTextNode('two'))
    const r = document.createRange()
    r.setStart(present(el.lastChild), 3)
    present(getSelection()).removeAllRanges()
    present(getSelection()).addRange(r)
    expect(codeSelection(el)).toEqual({ start: 7, end: 7 })
    expect(normalizeCode(el)).toBe(true)
    expect(el.childNodes).toHaveLength(2)
    expect(serializeEditorDOM(el)).toBe('one\ntwo')
    expect(codeSelection(el)).toEqual({ start: 7, end: 7 })
    expect(normalizeCode(el)).toBe(false)
  })

  it('puts the caret at the end of the text, never past the `<br>`', () => {
    const el = codeEditor()
    setEditorContent(el, 'x\n')
    setCursorAtEnd(el)
    const sel = present(getSelection())
    expect(sel.focusNode).toBe(el.firstChild)
    expect(sel.focusOffset).toBe(2)
  })

  it('writes its own edits with their selection', () => {
    const el = codeEditor()
    setEditorContent(el, 'abc')
    applyCodeEdit(el, { code: 'aXbc', start: 1, end: 2 })
    expect(serializeEditorDOM(el)).toBe('aXbc')
    expect(codeSelection(el)).toEqual({ start: 1, end: 2 })
  })
})

/// <reference lib="dom" />
// An editor, a caret, a selection and a typed character, for the row editor's
// inline tests (inline-code, inline-emphasis, web-links; RB7 of the test
// audit). The editors they make are removed from the page by each file's own
// `afterEach` (`document.body.replaceChildren()`).

import { repairInlineCode, setCursorAt, setEditorContent } from '../src/lib/editor-dom.js'

/** An editable row holding `content`, on the page. */
export function editor(content: string): HTMLDivElement {
  const el = document.createElement('div')
  el.setAttribute('contenteditable', 'true')
  document.body.appendChild(el)
  setEditorContent(el, content)
  return el
}

/** A collapsed selection at `offset` in `node`. */
export function caretAt(node: Node, offset: number): void {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  const sel = getSelection()
  if (sel === null) throw new Error('No selection to move')
  sel.removeAllRanges()
  sel.addRange(range)
}

/** The text from character `from` to `to` of the row selected. */
export function select(el: HTMLElement, from: number, to: number): void {
  const sel = getSelection()
  if (sel === null) throw new Error('No selection to move')
  setCursorAt(el, from)
  const start = sel.getRangeAt(0)
  setCursorAt(el, to)
  const end = sel.getRangeAt(0)
  const range = document.createRange()
  range.setStart(start.startContainer, start.startOffset)
  range.setEnd(end.startContainer, end.startOffset)
  sel.removeAllRanges()
  sel.addRange(range)
}

/** Type `ch` at the caret as the browser would, then repair as the editor does. */
export function type(el: HTMLElement, ch: string): void {
  const sel = getSelection()
  if (sel === null) throw new Error('No selection to type at')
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

// ---------------------------------------------------------------------------
// A code block's editor (C3, docs/plans/code-and-type.md)
//
// The editable carries `data-code`, and holds the code as one text node,
// line breaks and all, then a `<br>`: a block whose last line is empty
// needs one to show that line, and a trailing `<br>` on a line with text
// draws nothing. No pill, chip, link or inline code: what is typed is
// code. The editor writes every line break itself, as a `\n` in the text
// (Enter, a paste, a drop), and the browser is never let make one, so a
// `<br>` is never code: the code is the text, and `normalizeCode` puts back
// the shape after anything the browser did.
// ---------------------------------------------------------------------------

/** Whether `node` is a code block's editor. */
export function isCodeEditor(node: Node): boolean {
  return node instanceof HTMLElement && node.hasAttribute('data-code')
}

/** The code `el` holds: its text. */
export function readCode(el: Node): string {
  return el.textContent ?? ''
}

export function codeHtml(code: string): string {
  return `${escapeText(code)}<br>`
}

export function setCode(el: HTMLElement, code: string): void {
  const text = el.firstChild
  if (el.childNodes.length === 2 && text?.nodeType === Node.TEXT_NODE && el.lastChild?.nodeName === 'BR') {
    if ((text as Text).data !== code) (text as Text).data = code
    return
  }
  while (el.firstChild) el.removeChild(el.firstChild)
  el.append(document.createTextNode(code), document.createElement('br'))
}

/** The selection in `el`'s code, as offsets; null when it is elsewhere. */
export function codeSelection(el: HTMLElement): { start: number; end: number } | null {
  const range = rangeIn(el)
  if (range === null) return null
  const offsetOf = (node: Node, offset: number) => {
    if (node === el.firstChild && node.nodeType === Node.TEXT_NODE) return offset
    // Out of shape, or on the editor itself: the text before it.
    const before = document.createRange()
    before.selectNodeContents(el)
    before.setEnd(node, offset)
    return before.toString().length
  }
  return { start: offsetOf(range.startContainer, range.startOffset), end: offsetOf(range.endContainer, range.endOffset) }
}

/** Select `start`…`end` of `el`'s code, which `normalizeCode` has put in shape. */
export function setCodeSelection(el: HTMLElement, start: number, end = start): void {
  const sel = window.getSelection()
  const text = el.firstChild
  if (!sel || text?.nodeType !== Node.TEXT_NODE) return
  const length = (text as Text).length
  const range = document.createRange()
  range.setStart(text, Math.min(start, length))
  range.setEnd(text, Math.min(end, length))
  sel.removeAllRanges()
  sel.addRange(range)
}

/**
 * Put `el` back in shape (its code as one text node, then the `<br>`) after
 * an edit of the browser's, keeping the selection where it was in the code.
 * True when it had to.
 */
export function normalizeCode(el: HTMLElement): boolean {
  const text = el.firstChild
  if (el.childNodes.length === 2 && text?.nodeType === Node.TEXT_NODE && el.lastChild?.nodeName === 'BR') return false
  const selection = codeSelection(el)
  setCode(el, readCode(el))
  if (selection !== null) setCodeSelection(el, selection.start, selection.end)
  return true
}

/** Write an edit of the code editor's own (Enter, Tab, a paste) into `el`, with its selection. */
export function applyCodeEdit(el: HTMLElement, edit: { code: string; start: number; end: number }): void {
  setCode(el, edit.code)
  setCodeSelection(el, edit.start, edit.end)
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** The selection's range when both of its ends are inside `el`; null otherwise. */
export function rangeIn(el: HTMLElement): Range | null {
  const sel = window.getSelection()
  if (sel === null || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  return el.contains(range.startContainer) && el.contains(range.endContainer) ? range : null
}

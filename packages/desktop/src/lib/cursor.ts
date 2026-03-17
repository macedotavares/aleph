// Places the cursor at `offset` characters into the text content of `el`.
export function setCursorAt(el: HTMLDivElement, offset: number): void {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  const textNode = el.firstChild
  if (textNode && textNode.nodeType === Node.TEXT_NODE) {
    const clamped = Math.min(offset, (textNode as Text).length)
    range.setStart(textNode, clamped)
  } else {
    range.setStart(el, 0)
  }
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}

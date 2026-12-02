const ZWSP = '​'

/**
 * Backspace with the caret just after a link to a node, nothing but the
 * zero-width space the editor pads a trailing link with between them: the
 * link goes, whole, as it does in the middle of a sentence. Left to the
 * browser, the key deletes that padding and the editor's input path puts it
 * back, so a link at the end of a row could never be deleted (the user's
 * report, 2026-12-02). Only the link goes, as the browser takes one mid-sentence;
 * the spaces beside it are the next keys'. Returns whether a link was removed: the key is then
 * stopped and `input` dispatched, which saves the row.
 */
export function deleteLinkBeforeCaret(el: HTMLElement, key: { preventDefault(): void }): boolean {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed || !el.contains(sel.anchorNode)) return false
  const caret = sel.getRangeAt(0)
  const link = [...el.querySelectorAll<HTMLElement>(':scope > .inline-link')].reverse().find((candidate) => {
    const end = document.createRange()
    end.setStartAfter(candidate)
    end.collapse(true)
    if (end.compareBoundaryPoints(Range.START_TO_START, caret) > 0) return false
    const gap = document.createRange()
    gap.setStartAfter(candidate)
    gap.setEnd(caret.startContainer, caret.startOffset)
    return gap.toString().replaceAll(ZWSP, '') === ''
  })
  if (link?.contentEditable !== 'false') return false
  const before = link.previousSibling
  const after = link.nextSibling
  link.remove()
  if (el.textContent.replaceAll(ZWSP, '') === '') {
    // Nothing left: an empty editor, as the browser leaves one.
    el.replaceChildren()
    sel.collapse(el, 0)
  } else if (before instanceof Text) {
    sel.collapse(before, before.length)
  } else if (after instanceof Text) {
    sel.collapse(after, 0)
  } else {
    sel.collapse(el, 0)
  }
  key.preventDefault()
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }))
  return true
}

// Whether a selection in a row editor can become a link's label: Paste as
// a link over a selection keeps the selected words as the label only where
// they are plain text (`useBlockEditor`'s paste of an address).

import { serializeSelection } from './editor-dom.js'

/** Whether the selection in `el` is plain text a link can take: no link, chip or code in it or around it. */
export function selectionTakesLink(el: HTMLElement): boolean {
  if (serializeSelection(el) !== null) return false
  const range = window.getSelection()?.getRangeAt(0)
  if (!range) return false
  const inside = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest('.web-link, .inline-link, .file-chip, code') != null
  return !inside(range.startContainer) && !inside(range.endContainer) && range.cloneContents().querySelector('code') === null
}

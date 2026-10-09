// What the palette gives back when it closes (K1, docs/plans/command-palette.md):
// the element that had the focus when it opened, its selection, and, for a
// row, its held blur (`insert-link.ts`): the row the palette opened over
// stays as it was, an empty row and a lone link included, until the
// palette lets it go.

import { captureInsertTarget, releaseInsertTarget, type InsertTarget } from './insert-link.js'
import { selectOffsets, selectionOffsets } from './editor-dom.js'

export interface PaletteReturn {
  el: HTMLElement
  insert: InsertTarget | null
  selection: [number, number] | null
}

export function capturePaletteReturn(): PaletteReturn | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el === document.body) return null
  return { el, insert: captureInsertTarget(), selection: el.isContentEditable ? selectionOffsets(el) : null }
}

/**
 * Let the element go. `back`: the focus and the selection return to it,
 * for an action on it; otherwise its held blur runs, as for a click away.
 */
export function givePaletteReturn(r: PaletteReturn, back: boolean): void {
  if (r.insert !== null) releaseInsertTarget(r.insert, back)
  if (!back || !r.el.isConnected) return
  r.el.focus()
  if (r.selection !== null) selectOffsets(r.el, r.selection[0], r.selection[1])
}

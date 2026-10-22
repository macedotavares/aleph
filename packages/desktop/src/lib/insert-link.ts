// Cmd+F's "insert a link" (docs/plans/s3-search-box.md): the box, opened while
// a row was being edited, remembers the row and its caret, and hands a result
// back to be linked there. The row's editor listens for the event; a row that
// can take a link says so with `data-accepts-links`.
//
// While the box is open it holds the row (`lib/row-hold.ts`): what the
// row's blur does waits for the box.

import { getCursorOffset, setCursorAt } from './editor-dom.js'
import { holdRow, releaseRow } from './row-hold.js'

export const INSERT_LINK_EVENT = 'aleph:insert-link'

export interface InsertLinkDetail {
  blockId: string
  label: string
  /** The caret's offset in the row when the box opened. */
  offset: number
}

export interface InsertTarget {
  el: HTMLElement
  offset: number
}

/** The row being edited, if it can take a link, and where its caret is. */
export function captureInsertTarget(): InsertTarget | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || !el.hasAttribute('data-accepts-links')) return null
  holdRow(el)
  return { el, offset: getCursorOffset(el) }
}

export function insertLinkAt(target: InsertTarget, blockId: string, label: string): void {
  releaseRow(target.el, false)
  const detail: InsertLinkDetail = { blockId, label, offset: target.offset }
  target.el.dispatchEvent(new CustomEvent(INSERT_LINK_EVENT, { detail }))
}

/**
 * The box closed with no link. `back`: the caret returns where it was
 * (Escape). Otherwise the row's held blur runs now (a result opened, a click
 * outside the box).
 */
export function releaseInsertTarget(target: InsertTarget, back: boolean): void {
  if (!releaseRow(target.el, !back)) return
  if (back && target.el.isConnected) {
    target.el.focus()
    setCursorAt(target.el, target.offset)
  }
}

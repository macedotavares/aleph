// Cmd+F's "insert a link" (docs/plans/s3-search-box.md): the box, opened while
// a row was being edited, remembers the row and its caret, and hands a result
// back to be linked there. The row's editor listens for the event; a row that
// can take a link says so with `data-accepts-links`.
//
// While the box is open it holds the row: what the row's blur does (an empty
// row trashed, a sole link made a clone) waits for the box. An empty row the
// + just made is where the link goes, and trashing it on the way into the box
// left Cmd+Enter nothing to link into (TASKS.md, 2026-10-08).

import { getCursorOffset, setCursorAt } from './editor-dom.js'

export const INSERT_LINK_EVENT = 'aleph:insert-link'
/** The box let the row go with no link: the blur it held runs now. */
export const SETTLE_BLUR_EVENT = 'aleph:settle-blur'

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

/** The row the open box holds. */
let held: HTMLElement | null = null

/** The row being edited, if it can take a link, and where its caret is. */
export function captureInsertTarget(): InsertTarget | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || !el.hasAttribute('data-accepts-links')) return null
  held = el
  return { el, offset: getCursorOffset(el) }
}

/** Whether the box holds this row, so its blur waits. */
export function isHeldForInsert(el: HTMLElement | null): boolean {
  return el !== null && el === held
}

export function insertLinkAt(target: InsertTarget, blockId: string, label: string): void {
  if (held === target.el) held = null
  const detail: InsertLinkDetail = { blockId, label, offset: target.offset }
  target.el.dispatchEvent(new CustomEvent(INSERT_LINK_EVENT, { detail }))
}

/**
 * The box closed with no link. `back`: the caret returns where it was
 * (Escape). Otherwise the row's held blur runs now (a result opened, a click
 * outside the box).
 */
export function releaseInsertTarget(target: InsertTarget, back: boolean): void {
  if (held !== target.el) return
  held = null
  if (!target.el.isConnected) return
  if (back) {
    target.el.focus()
    setCursorAt(target.el, target.offset)
  } else {
    target.el.dispatchEvent(new CustomEvent(SETTLE_BLUR_EVENT))
  }
}

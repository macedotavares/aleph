// Putting text into the row being edited from outside its editor: Cmd+F's
// "insert a link" (docs/plans/s3-search-box.md), the formula picker's pick
// and pointing (FX3, docs/plans/fx3-picking-and-pointing.md 2.8). Each sends
// `INSERT_EVENT` to the row's editor with canonical text and the range of
// visible text it replaces; the editor's one listener (`takeInserts`) puts it
// in and saves it as typing. A row that can take a link says so with
// `data-accepts-links`. A page's title listens too, for the `{=` gesture of
// FX5 (`removeChip` and `wrapTypedFormula`), and takes no link from Cmd+F.
//
// Cmd+F's box, opened while a row was being edited, remembers the row and its
// caret, and hands a result back to be linked there. While the box is open it
// holds the row (`lib/row-hold.ts`): what the row's blur does waits for the box.

import { formatOrgLink } from '@aleph/shared'
import { getCursorOffset, insertContentAtCursor, selectOffsets, setCursorAt } from './editor-dom.js'
import { holdRow, releaseRow } from './row-hold.js'

export const INSERT_EVENT = 'aleph:insert'

export interface InsertDetail {
  /** Canonical text, its links as `[[id:…][label]]`: they land as pills. */
  content: string
  /** The range of the editor's visible text it replaces; equal for an insert at a caret. */
  from: number
  to: number
}

/** Put `detail.content` into `el`, the editor of the row being edited, over `detail.from` to `detail.to`. */
export function insertInto(el: HTMLElement, detail: InsertDetail): void {
  el.dispatchEvent(new CustomEvent(INSERT_EVENT, { detail }))
}

/**
 * The one listener for `INSERT_EVENT` in an editor, a row's or a page's
 * title: each puts its text in over its range, live pills and chips, the
 * caret after it, then `inserted` saves it as typing. The function that
 * stops listening.
 */
export function takeInserts(el: HTMLElement, inserted: () => void): () => void {
  const onInsert = (e: Event) => {
    const { content, from, to } = (e as CustomEvent<InsertDetail>).detail
    el.focus()
    selectOffsets(el, from, to)
    insertContentAtCursor(el, content)
    inserted()
  }
  el.addEventListener(INSERT_EVENT, onInsert)
  return () => {
    el.removeEventListener(INSERT_EVENT, onInsert)
  }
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
  insertInto(target.el, { content: formatOrgLink(blockId, label), from: target.offset, to: target.offset })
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

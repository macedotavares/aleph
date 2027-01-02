// Rows on the clipboard (docs/plans/rows-on-the-clipboard.md): copy, cut,
// paste with structure, Paste as Clones and Duplicate.
//
// A selection travels as the org file would write it (the plan's §1): its
// headings with their drawers, a clone as a bare placement line. A paste
// reads that text as a load reads the file, rule 3 for IDs. These types are
// the seam between the renderer, which knows the selection, and the main
// process, which knows the subtrees.

import type { TakenOut } from './outline-edit.js'

/** Aleph's own clipboard flavour, beside `text/plain` and `text/html`. */
export const ROWS_CLIPBOARD_MIME = 'application/x-aleph-rows'

/** The flavour's version: a paste refuses a payload it can't read. */
export const ROWS_CLIPBOARD_VERSION = 1

/**
 * Aleph's own flavour for text copied from inside a row's editor (FX5 2.23):
 * the selection's links and formulas whole, written only when the
 * `text/plain` beside it differs, each formula there as its value.
 */
export const TEXT_CLIPBOARD_MIME = 'application/x-aleph-text'

/** A row the user copied, cut or duplicated, as the selection names it. */
export interface ClipboardSourceRow {
  /** The row's placement; null for a row with none (a value row is never sent). */
  placementId: string | null
  blockId: string
  /**
   * A row listed by a surface that isn't the tree: a References entry, a
   * search result. It copies as a clone of its node (the plan's §3).
   */
  listed?: boolean
}

export interface CopyRowsRequest {
  /** The top-most selected rows, in document order. */
  rows: ClipboardSourceRow[]
  mode: 'copy' | 'cut'
}

/** Aleph's own flavour, stored as JSON under `ROWS_CLIPBOARD_MIME`. */
export interface RowsClipboardPayload {
  version: typeof ROWS_CLIPBOARD_VERSION
  /** The workspace it was copied in (its index key). */
  workspace: string
  mode: 'copy' | 'cut'
  /**
   * The selection as the file would write it: levels rebased so the copied
   * rows are level 1, drawers included, a clone as a bare placement line.
   */
  org: string
  /** The rows as copied, in order: a cut's paste moves them, Paste as Clones places them. */
  rows: Array<{ placementId: string | null; blockId: string; clone: boolean }>
  /**
   * The placement each heading of `org` was copied from, in the order the
   * headings appear; null for a heading that stood for no placement of its
   * own (a calendar day copied as its date link).
   */
  placements: Array<string | null>
  /**
   * Each heading's open or closed state where it was copied, aligned with
   * `placements`. The renderer fills it in, since collapse lives there.
   */
  collapsed?: boolean[]
}

/** What a copy puts on the clipboard. */
export interface CopiedRows {
  /** Aleph's flavour, before the renderer adds `collapsed` and writes it. Null for another person's rows, which a paste makes anew from the other two. */
  payload: RowsClipboardPayload | null
  /** `text/plain`: Org headings without drawers (stars, `:tags:`, links as links). */
  plain: string
  /** `text/html`: a nested list of the rows' text, links as their labels. */
  html: string
  /** Rows that went in. Zero when the selection held nothing that copies (the bell). */
  count: number
}

/**
 * Where a paste lands (the plan's §4). The rows go in as siblings of the
 * named row, or as the last children of the named block.
 */
export type PasteTarget =
  | { kind: 'after'; placementId: string }
  | { kind: 'before'; placementId: string }
  /** In place of an empty row, which the paste trashes. */
  | { kind: 'replace'; placementId: string }
  /** The last children of `parentId`: a page with no row picked, or an empty page. */
  | { kind: 'end'; parentId: string }

export interface PasteRowsRequest {
  target: PasteTarget
  /** Aleph's flavour as read from the clipboard (JSON), when it was there. */
  payload: string | null
  /** `text/plain` as read from the clipboard. */
  text: string
  /** Paste as Clones (Shift+Cmd+V): Aleph's rows become placements of their nodes. */
  asClones?: boolean
}

export interface DuplicateRowsRequest {
  /** The top-most rows, in document order; each sibling run's copies go after it. */
  rows: ClipboardSourceRow[]
}

/**
 * What undo needs to take a paste back and redo needs to put it back with
 * the same IDs. Opaque to the renderer, which hands it back as it came.
 */
export interface PasteReceipt {
  /**
   * Blocks the paste made, at the top of each subtree it made: undo trashes
   * them, redo restores them, and their descendants come and go with them.
   */
  created: Array<{ blockId: string; placementId: string }>
  /**
   * Placements the paste gave nodes that already existed (a clone, a cut's
   * detached row): undo removes them, redo places them again under fresh
   * placement IDs, which the receipt redo returns carries.
   */
  placed: Array<{
    placementId: string
    blockId: string
    parentId: string
    position: string
    isReference: boolean
  }>
  /**
   * A cut's rows the paste brought back from the trash and moved to the
   * paste point: undo moves each back and trashes it again.
   */
  restored: Array<{
    blockId: string
    placementId: string
    fromParentId: string | null
    fromPosition: string
    toParentId: string
    toPosition: string
    /** The paste took the row out of a shared node: its undo takes it back first. */
    takenOut?: TakenOut
  }>
  /** The empty row a `replace` paste trashed: undo restores it. */
  replaced: string | null
  /** Tag blocks the paste made for tag names the workspace didn't have: undo trashes them. */
  tagBlocks: string[]
  /**
   * The token of the fill a cut's row moved back in, or a node placed, took
   * from the row it went under (docs/plans/field-from-parent.md): undo takes
   * those values away, and redo writes them again with the same ids.
   */
  fill?: string
}

/** What a paste or a Duplicate made, for the renderer to land and to record. */
export interface PastedRows {
  /** The rows made at the target, in order: the selection after a paste from one. */
  rows: Array<{ placementId: string; blockId: string }>
  /**
   * The placement each heading of the payload became, aligned with the
   * payload's `placements`; null where a heading made none. The renderer
   * carries each copied row's open or closed state across with it.
   */
  headingPlacements: Array<string | null>
  /**
   * The placement each of those headings was copied from, aligned with
   * `headingPlacements`: a Duplicate carries each row's open or closed state
   * across from it, in the page it was made in.
   */
  sourcePlacements: Array<string | null>
  /** The last row made, in document order: where the caret goes. */
  lastBlockId: string | null
  /** Rows refused (a clone under a parent that holds its node): the renderer rings the bell. */
  refused: number
  receipt: PasteReceipt
}

/**
 * Aleph's own rows, read back from the flavour's JSON: null for anything
 * else, a version this one can't read among them. The renderer and the
 * main process read the clipboard alike.
 */
export function readRowsClipboardPayload(json: string | null): RowsClipboardPayload | null {
  if (json === null || json === '') return null
  try {
    // Anything can stand on the clipboard: each field is checked before the whole is trusted.
    const payload = JSON.parse(json) as Partial<Record<keyof RowsClipboardPayload, unknown>>
    return payload.version === ROWS_CLIPBOARD_VERSION && typeof payload.org === 'string' ? (payload as RowsClipboardPayload) : null
  } catch {
    // why: clipboard text that isn't Aleph's own rows is pasted as text.
    return null
  }
}

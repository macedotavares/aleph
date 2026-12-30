// A node's history (H2, docs/plans/history.md): its versions, a page as it
// was at one of them, and a Restore that stays inside the page.

import type { TrashValueFrom } from './trash.js'

/** The id a row a version removed is put back under, in the view of that version: `ghost-<id>`. */
export const GHOST_PREFIX = 'ghost-'

/**
 * Who made a version: Aleph's saves, an edit made outside Aleph, or the
 * phone's captures as the desktop filed them (M2).
 */
export type HistoryWriter = 'aleph' | 'outside' | 'phone'

/** One version of a node's page, as the list shows it. */
export interface NodeVersion {
  commit: string
  /** When its text was saved, in ms. */
  at: number
  writer: HistoryWriter
  /** The node's own text or fields changed in it, or only rows under it. */
  self: boolean
  /** Rows under the node, as it is now, that the version changed. */
  changed: number
  /** The first version: history starts here. */
  first: boolean
  /** Who made it, in a node shared with other people: each by name, null for you and '' for someone with no name here. */
  by?: Array<string | null>
}

/** What a version changed on the page it was opened for, as placements `parent>child` and blocks. */
export interface VersionMarks {
  added: string[]
  changed: string[]
  /** Rows the version removed, put back as ghosts where they were. */
  removed: string[]
}

/** A version opened for reading: reads that carry `scope` answer from it. */
export interface OpenedVersion {
  scope: string
  marks: VersionMarks
  /** Whether the node is in the version at all. */
  exists: boolean
}

/** The rows a Restore touched, before and after: undo writes one, redo the other. */
export interface RestoreReceipt {
  /** Blocks whose rows the restore wrote. */
  blocks: string[]
  /** Parents whose child lists it wrote. */
  parents: string[]
  before: RowSnapshot
  after: RowSnapshot
  /** Rows the restore put back, made, and copied: for undo's wash. */
  restored: number
  copied: number
  /** Values taken out of the Trash into their property, whose Library entry undo files again (backlog #96). */
  unfiled: string[]
  /** Values the restore put in the Trash, each with the row and the property it left: undo brings them back. */
  left: Array<{ id: string; from: TrashValueFrom | null }>
  /** In a shared node, the texts Restore wrote, in place of the rows: undo takes them back and leaves what others typed since. */
  shared?: { node: string; texts: RestoredText[] }
}

/** A row of a shared node whose text a Restore wrote. */
export interface RestoredText {
  id: string
  before: string
  after: string
}

/** Rows by table, as SQLite returns them. Opaque to the renderer. */
export type RowSnapshot = Record<string, Array<Record<string, unknown>>>

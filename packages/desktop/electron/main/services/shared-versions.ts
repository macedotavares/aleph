// The versions of a shared node, asked of whoever keeps its document
// (docs/plans/shared-node.md, SN5). The sharing service offers them for the
// index it follows, and History reads them here: neither imports the other.

import type { Database } from 'better-sqlite3'

/** A version of a shared node: one person's changes, or several's who typed at once. */
export interface SharedVersion {
  /** Where the document stood once it was made (`isSharedVersionId`). */
  id: string
  at: number
  /** Each by name, null for this person and '' for someone with no name here. */
  by: Array<string | null>
  /** The rows whose text it changed; empty for the first, which holds what was shared. */
  rows: string[]
}

export interface SharedVersionsPort {
  /** The node's versions, newest first, the last of them what was shared; null for a node with no document here. */
  list(node: string): SharedVersion[] | null
  /** Each row's text at a version; null for one the document doesn't hold. */
  textsAt(node: string, version: string): Map<string, string> | null
}

const offered = new WeakMap<Database, SharedVersionsPort>()

export function offerSharedVersions(db: Database, port: SharedVersionsPort): void {
  offered.set(db, port)
}

/** What the sharing service offers for `db`, or null while it follows no shared node there. */
export const sharedVersions = (db: Database): SharedVersionsPort | null => offered.get(db) ?? null

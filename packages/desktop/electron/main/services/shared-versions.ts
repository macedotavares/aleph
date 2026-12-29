// The versions of a shared node, asked of whoever keeps its document
// (docs/plans/shared-node.md, SN5). The sharing service offers them for the
// index it follows, and History reads them here: neither imports the other.

import type { RestoredText } from '@aleph/shared'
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
  /** Each row's text at a version, and the rows it changed as its list said; null for one the document doesn't hold. */
  at(node: string, version: string): { texts: Map<string, string>; rows: readonly string[] } | null
  /** Gives each of `rows` the text it had at a version, for everyone in the node: what each read before and after. Null for a node or a version that isn't here. */
  restore(node: string, version: string, rows: ReadonlySet<string>): Promise<RestoredText[] | null>
  /** Gives rows a text for everyone in the node, each merged with what others changed since `base`. False for a node that isn't here. */
  rewrite(node: string, rows: ReadonlyArray<{ id: string; text: string; base: string }>): Promise<boolean>
}

const offered = new WeakMap<Database, SharedVersionsPort>()

export function offerSharedVersions(db: Database, port: SharedVersionsPort): void {
  offered.set(db, port)
}

/** What the sharing service offers for `db`, or null while it follows no shared node there. */
export const sharedVersions = (db: Database): SharedVersionsPort | null => offered.get(db) ?? null

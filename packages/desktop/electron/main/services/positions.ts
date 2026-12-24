// Sibling position keys for the main process.
//
// Placements are ordered by a fractional-index TEXT key compared
// byte-wise. Several creators computed the next key with
// `MAX(CAST(position AS INTEGER))`, which reads every such key as 0 — so
// each new tag, container, option set and definition got the same key as
// the one before it, and their order was whatever SQLite returned.

import type { Database } from 'better-sqlite3'
import { indexToKey } from '@aleph/org'
import { generateKeyBetween } from '@aleph/shared'
import { statement } from '../db/statements.js'

function siblingCount(db: Database, parentId: string): number {
  return statement(db, 'SELECT COUNT(*) FROM placements WHERE parent_id = ?', { pluck: true }).get(parentId) as number
}

/** A key after every sibling under `parentId`. */
export function positionAfterLast(db: Database, parentId: string): string {
  const last = statement(db, 'SELECT MAX(position) FROM placements WHERE parent_id = ?', { pluck: true }).get(
    parentId,
  ) as string | null
  try {
    return generateKeyBetween(last, null)
  } catch {
    // why: a key fractional-indexing refuses to parse. Counting siblings still
    // lands after the loader's own keys, which are the common case.
    return indexToKey(siblingCount(db, parentId))
  }
}

/** A key before every sibling under `parentId`. */
export function positionBeforeFirst(db: Database, parentId: string): string {
  const first = db
    .prepare('SELECT MIN(position) FROM placements WHERE parent_id = ?')
    .pluck()
    .get(parentId) as string | null
  try {
    return generateKeyBetween(null, first)
  } catch {
    // why: a key fractional-indexing refuses to parse; the row goes first.
    return indexToKey(0)
  }
}

/**
 * A key right after the sibling at `after` under `parentId`, before the next one the
 * index holds: the window's own key for the row can tie with a sibling its list
 * doesn't hold (backlog #1945). After the last row when none follows.
 */
export function positionAfter(db: Database, parentId: string, after: string): string {
  const next = statement(db, 'SELECT MIN(position) FROM placements WHERE parent_id = ? AND position > ?', { pluck: true }).get(
    parentId,
    after,
  ) as string | null
  try {
    return generateKeyBetween(after, next)
  } catch {
    // why: a key fractional-indexing refuses to parse; the row goes last.
    return positionAfterLast(db, parentId)
  }
}

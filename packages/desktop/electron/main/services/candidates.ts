// A list ordered by when each block changed, up to a limit, read from the
// blocks one clause looks up or by the walk of every block in that order,
// whichever reads fewer (EA5, docs/plans/ea5-statements-that-read-what-they-need.md).

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'

/**
 * Whether `count` candidates looked up read fewer rows than the walk would
 * to fill `limit`. The walk, newest first, meets a match about every
 * blocks / count rows when the matches are spread through the workspace, so
 * it reads about limit × blocks / count; the lookup reads `count` and sorts
 * them. The lookup wins below √(limit × blocks): a tag most rows carry fills
 * a page in a few hundred rows of the walk, a rare one in a few lookups.
 */
export function lookupBeatsWalk(db: Database, count: number, limit: number): boolean {
  // The highest rowid stands for the count of blocks, without reading them.
  const blocks = (statement(db, 'SELECT MAX(rowid) FROM blocks', { pluck: true }).get() as number | null) ?? 0
  return count * count <= limit * blocks
}

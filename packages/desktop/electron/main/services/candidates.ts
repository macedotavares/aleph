// A list ordered by when each block changed, up to a limit, read from the
// blocks one clause looks up or by the walk of every block in that order,
// whichever reads fewer (EA5, docs/plans/ea5-statements-that-read-what-they-need.md).

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'

/**
 * The most candidates a lookup may give and still read fewer rows than the
 * walk. The walk, newest first, meets a match about every blocks / count
 * rows when the matches are spread through the workspace, so it reads about
 * limit × blocks / count rows to fill `limit`; the lookup reads `count` and
 * sorts them. The lookup reads fewer below √(limit × blocks): a tag most
 * rows carry fills a page in a few hundred rows of the walk, a rare one in a
 * few lookups.
 */
export function lookupCap(db: Database, limit: number): number {
  // The highest rowid stands for the count of blocks, without reading them.
  const blocks = (statement(db, 'SELECT MAX(rowid) FROM blocks', { pluck: true }).get() as number | null) ?? 0
  return Math.floor(Math.sqrt(limit * blocks))
}

/** How many rows `sql` gives, counted no further than `cap` + 1: past the cap, the walk reads fewer. */
export function countUpTo(db: Database, sql: string, params: readonly unknown[], cap: number): number {
  return statement(db, `SELECT COUNT(*) FROM (SELECT 1 FROM (${sql}) LIMIT ${cap + 1})`, { pluck: true }).get(...params) as number
}

/**
 * The choice a test can make for every list (`vi.spyOn(planning, 'lookupCap')`):
 * a cap of 0 walks always, one of Infinity looks up whenever a clause can.
 * Lists read `planning.lookupCap` so a test holds both reads to one answer.
 */
export const planning = { lookupCap }

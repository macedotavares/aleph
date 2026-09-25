// Which blocks are the calendar, and why nothing files or clones them.
//
// A year, a month or a day has one home: its place under Calendar. A mention
// of a date is a link to that home. It never becomes a clone of the day, and
// the day never gains a Library placement.
//
// Both used to happen. An @-mention of a day on its own row went through
// `convertToClone`, which placed the day under the row's parent and filed it
// in the Library besides. The Library placement then counted as canonical:
// opening the day from a pill landed on "Library › 25", and the next save
// moved the day's whole body under the Library, leaving a link in the
// calendar.
//
// Blocks written INSIDE a day are ordinary content and fall outside this
// rule. Only the three calendar levels are covered.

import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, LIBRARY_BLOCK_ID } from '@aleph/org'

/** Years, months and days: the first three levels under Calendar. */
const CALENDAR_BLOCKS_CTE =
  'WITH RECURSIVE cal(id, depth) AS ( ' +
  'SELECT block_id, 1 FROM placements WHERE parent_id = ? ' +
  'UNION ALL ' +
  'SELECT p.block_id, c.depth + 1 FROM placements p JOIN cal c ON p.parent_id = c.id WHERE c.depth < 3 ' +
  ') '

/** True for a calendar year, month or day. */
export function isCalendarBlock(db: Database, blockId: string): boolean {
  const row = db
    .prepare(`${CALENDAR_BLOCKS_CTE}SELECT EXISTS(SELECT 1 FROM cal WHERE id = ?) AS n`)
    .get(DAYS_BLOCK_ID, blockId) as { n: number }
  return row.n > 0
}

/**
 * Drop the Library placement of every calendar block. Idempotent, and run as
 * a repair pass on every load so a workspace written by an older build heals
 * on the next save.
 *
 * Safe to run blind: a calendar block is one by virtue of its placement under
 * Calendar, so it always keeps that one.
 */
export function dropCalendarBlocksFromLibrary(db: Database): void {
  db.prepare(
    `${CALENDAR_BLOCKS_CTE}DELETE FROM placements WHERE parent_id = ? AND block_id IN (SELECT id FROM cal)`,
  ).run(DAYS_BLOCK_ID, LIBRARY_BLOCK_ID)
}

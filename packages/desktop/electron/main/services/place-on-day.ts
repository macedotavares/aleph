// Bring back on…: a node placed again at the end of a day, so it shows there
// that day and is the same node in both places: ticked there, it is ticked
// everywhere (backlog #128).

import { ANCHOR_BLOCK_IDS, type Placement } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { AppError, type Ctx } from './context.js'
import { getOrCreateDate } from './calendar-dates.js'
import { isCalendarBlock } from './calendar-blocks.js'
import { createPlacement } from './placement-edits.js'
import { positionAfterLast } from './positions.js'

/**
 * The node placed last on the day `year-month-day`, the day made when it has
 * no page yet, in one transaction. The placement is the node's own, written
 * `[[id:…]]`, as Move to… leaves one. Null when the node stands on that day
 * already: a node appears at most once under one parent. An anchor and a
 * calendar block are refused, as wherever they would move.
 */
export function placeOnDay(ctx: Ctx, blockId: string, year: number, month: number, day: number): Placement | null {
  const { db } = ctx
  return db.transaction((): Placement | null => {
    if (statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true }).get(blockId) === undefined) {
      throw AppError.notFound(blockId)
    }
    if (ANCHOR_BLOCK_IDS.has(blockId) || isCalendarBlock(db, blockId)) {
      throw AppError.invalidInput('an anchor or a calendar block is not placed on a day')
    }
    const { dayId } = getOrCreateDate(ctx, year, month, day)
    const there = statement(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?', { pluck: true }).get(blockId, dayId)
    if (there !== undefined) return null
    return createPlacement(ctx, blockId, dayId, positionAfterLast(db, dayId))
  })()
}

// Quick capture (W2, docs/plans/tabs-and-windows.md): the one row the
// capture window holds, made at the end of today's day node when the window
// opens, and what becomes of it when the window goes. A row left blank goes
// as a blank row goes on blur, to the trash, which hides blanks.

import type { Database } from 'better-sqlite3'
import { generateKeyBetween, type CaptureRow } from '@aleph/shared'
import type { Ctx } from './context.js'
import { createBlock, getOrCreateToday } from './blocks.js'
import { getChildren } from './placements.js'
import { trashBlock } from './trash.js'

/** A new row at the end of today's day node, today made if needed. */
export function startCapture(ctx: Ctx): CaptureRow {
  const { dayId, monthId } = getOrCreateToday(ctx)
  const last = ctx.db
    .prepare('SELECT position FROM placements WHERE parent_id = ? ORDER BY position DESC LIMIT 1')
    .pluck()
    .get(dayId) as string | undefined
  const item = createBlock(ctx, '', null, dayId, generateKeyBetween(last ?? null, null))
  return { item, dayId, monthId }
}

/**
 * The open capture's row again, as its window comes back after a click
 * elsewhere put it away: null when the row has gone to the trash, or isn't
 * under today any more (moved, or the day turned), so a new one is made.
 */
export function resumeCapture(ctx: Ctx, blockId: string): CaptureRow | null {
  const { dayId, monthId } = getOrCreateToday(ctx)
  const item = getChildren(ctx, dayId).find(c => c.block.id === blockId)
  return item === undefined ? null : { item, dayId, monthId }
}

/** Whether the row holds nothing: no text, note, tag, value or row under it, and one place. */
export function isBlankCapture(db: Database, blockId: string): boolean {
  const block = db.prepare('SELECT content, note FROM blocks WHERE id = ?').get(blockId) as
    | { content: string; note: string }
    | undefined
  if (block === undefined) return false
  if (block.content.trim() !== '' || block.note.trim() !== '') return false
  const count = (sql: string) => db.prepare(sql).pluck().get(blockId) as number
  return (
    count('SELECT COUNT(*) FROM placements WHERE parent_id = ?') === 0 &&
    count('SELECT COUNT(*) FROM placements WHERE block_id = ?') === 1 &&
    count('SELECT COUNT(*) FROM block_tags WHERE block_id = ?') === 0 &&
    count('SELECT COUNT(*) FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?') === 0
  )
}

/** The window went: a blank row goes to the trash. Returns whether it went. */
export function endCapture(ctx: Ctx, blockId: string): boolean {
  if (!isBlankCapture(ctx.db, blockId)) return false
  trashBlock(ctx, blockId)
  ctx.requestOrgSync()
  return true
}

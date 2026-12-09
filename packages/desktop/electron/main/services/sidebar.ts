// The sidebar's Recent and its settings (TASKS.md, Sidebar, your answers of
// 2026-10-18).
//
// Recent is a read of the activity log: the last nodes opened, distinct, the
// page in view included, the latest first. The sections' anchors and the
// calendar's years, months and days are left out, and so is a node in the
// Trash. With the log off (Settings › Storage › Record activity), Recent
// holds what it had.
//
// The settings are the workspace's, in its `.aleph/settings.json`
// (`../workspace-settings.ts`), kept and read as the rest of its settings.

import { ANCHOR_BLOCK_IDS, present, type BlockWithPlacement } from '@aleph/shared'
import { getBlockRows } from './result-rows.js'
import { isCalendarBlock } from './calendar-blocks.js'
import { completeRows } from './complete-rows.js'
import type { Ctx } from './context.js'

/** Views read at a time, newest first, while Recent fills. */
const PAGE = 64

/** The nodes among `views` not seen before and not an anchor or a Calendar block; each is marked seen. */
function freshNodes(ctx: Ctx, views: ReadonlyArray<{ id: number; block: string }>, seen: Set<string>): string[] {
  const fresh: string[] = []
  for (const { block } of views) {
    if (seen.has(block)) continue
    seen.add(block)
    if (ANCHOR_BLOCK_IDS.has(block) || isCalendarBlock(ctx.db, block)) continue
    fresh.push(block)
  }
  return fresh
}

/** The last `limit` distinct nodes opened, the latest first. */
export function recentNodes(ctx: Ctx, limit: number): BlockWithPlacement[] {
  const log = ctx.activity
  if (log === undefined || limit <= 0) return []
  const order: string[] = []
  const seen = new Set<string>()
  let before: number | undefined
  for (;;) {
    const views = log.recentViews(PAGE, before)
    if (views.length === 0) break
    const fresh = freshNodes(ctx, views, seen)
    before = present(views.at(-1)).id
    // Live ones only: a node trashed or gone since is no row.
    const rows = getBlockRows(ctx, fresh)
    for (const id of fresh) {
      if (rows.has(id)) order.push(id)
      if (order.length === limit) break
    }
    if (order.length === limit || views.length < PAGE) break
  }
  const rows = getBlockRows(ctx, order)
  // Each a row of the sidebar's outline (R4): what it draws comes with it.
  return completeRows(ctx, order.flatMap((id) => {
    const row = rows.get(id)
    return row === undefined ? [] : [row]
  }))
}

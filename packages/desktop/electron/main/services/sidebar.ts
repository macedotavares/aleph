// The sidebar's Recent and its settings (TASKS.md, Sidebar, your answers of
// 2026-10-18).
//
// Recent is a read of the activity log: the last nodes opened, distinct, the
// page in view included, the latest first. The sections' anchors and the
// calendar's years, months and days are left out, and so is a node in the
// Trash. With the log off (Settings › Storage › Record activity), Recent
// holds what it had.
//
// The settings are the workspace's: `sidebar.json` beside its index in app
// data, until workspace settings move them into its `.aleph/` folder.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ANCHOR_BLOCK_IDS, readSidebarSettings, type BlockWithPlacement, type SidebarSettings } from '@aleph/shared'
import { getBlockRows } from './blocks.js'
import { isCalendarBlock } from './calendar-blocks.js'
import type { Ctx } from './context.js'

const FILE_NAME = 'sidebar.json'

/** Views read at a time, newest first, while Recent fills. */
const PAGE = 64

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
    const fresh: string[] = []
    for (const { id, block } of views) {
      before = id
      if (seen.has(block)) continue
      seen.add(block)
      if (ANCHOR_BLOCK_IDS.has(block) || isCalendarBlock(ctx.db, block)) continue
      fresh.push(block)
    }
    // Live ones only: a node trashed or gone since is no row.
    const rows = getBlockRows(ctx, fresh)
    for (const id of fresh) {
      if (rows.has(id)) order.push(id)
      if (order.length === limit) break
    }
    if (order.length === limit || views.length < PAGE) break
  }
  const rows = getBlockRows(ctx, order)
  return order.flatMap((id) => {
    const row = rows.get(id)
    return row === undefined ? [] : [row]
  })
}

/** The workspace's sidebar settings, or the defaults. */
export function getSidebarSettings(ctx: Ctx): SidebarSettings {
  if (ctx.indexDir === undefined) return readSidebarSettings(null)
  const path = join(ctx.indexDir, FILE_NAME)
  if (!existsSync(path)) return readSidebarSettings(null)
  try {
    return readSidebarSettings(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    return readSidebarSettings(null)
  }
}

/** Keep the workspace's sidebar settings, read back as stored. */
export function setSidebarSettings(ctx: Ctx, settings: SidebarSettings): SidebarSettings {
  const clean = readSidebarSettings(settings)
  if (ctx.indexDir !== undefined) writeFileSync(join(ctx.indexDir, FILE_NAME), `${JSON.stringify(clean, null, 2)}\n`, 'utf8')
  return clean
}

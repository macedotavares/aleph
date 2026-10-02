// The width an image row was resized to (A2, docs/plans/attachments.md):
// a local convenience in SQLite beside the graph's node positions (decided
// 2026-10-02), never written to the org file. Kept across loads and carried
// into a rebuilt index (open-workspace.ts, LocalState).

import type { Ctx } from './context.js'
import { nowMs } from './context.js'

/** The saved width for `blockId`, or null for the default size. */
export function getAssetWidth(ctx: Ctx, blockId: string): number | null {
  const row = ctx.db
    .prepare('SELECT width FROM asset_widths WHERE block_id = ?')
    .pluck()
    .get(blockId) as number | undefined
  return row ?? null
}

/** Save the dragged width; null returns the row to the default size. */
export function setAssetWidth(ctx: Ctx, blockId: string, width: number | null): void {
  if (width === null) {
    ctx.db.prepare('DELETE FROM asset_widths WHERE block_id = ?').run(blockId)
    return
  }
  ctx.db
    .prepare(
      `INSERT INTO asset_widths (block_id, width, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(block_id) DO UPDATE SET width = excluded.width, updated_at = excluded.updated_at`,
    )
    .run(blockId, Math.round(width), nowMs())
}

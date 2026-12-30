// The rows Aleph takes away for good and gives back: the bare row at a
// placement, which leaves nothing for the Trash to keep, and a removed row made
// again as it was (docs/plans/split-placements.md, seam 11, split out of
// clones.ts).

import type { ContentKind, RemovedRow } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { settleSharedAt } from '../org-sync/shared-blocks.js'
import { pluckGet } from './sql-rows.js'
import { bringBackEmptied } from './taken-rows.js'
import { inFieldSql } from './node-places.js'
import { assertNotShared, assertSharedRowMade } from './shared-guard.js'

/**
 * The row at a placement, when it holds nothing but its text and that one
 * place: no note, task, tag, field, view, query, other names or clipping,
 * no row under it and no other place, and nothing links to it or names it
 * in a field. Such a row leaves nothing for the Trash to keep when Aleph
 * takes it away as it tidies the outline; anything more goes to the trash.
 * It is the "nothing on it or under it" half of an empty row: the other
 * half is its text (`emptyRowText`), and `take-away.ts`'s `takeAwayEmpty`
 * reads both when a delete reaches the Trash's door.
 */
const bareRowSql = (children: string) => `
  SELECT b.id, b.content, b.type, b.created_at, b.updated_at, p.parent_id, p.position, p.created_at, p.is_reference
    FROM placements p JOIN blocks b ON b.id = p.block_id
   WHERE p.id = ?
     AND b.kind IS NULL AND b.template_tag IS NULL AND b.template_source_id IS NULL
     AND b.note = '' AND b.task_state IS NULL AND b.closed_at IS NULL AND b.planning IS NULL
     AND b.code_header IS NULL AND b.aliases IS NULL AND b.last_repeat IS NULL
     AND b.clip_place IS NULL AND b.clip_document IS NULL
     AND b.id NOT IN (SELECT block_id FROM trash)
     AND NOT EXISTS (SELECT 1 FROM placements o WHERE o.block_id = b.id AND o.id != p.id)
     AND NOT EXISTS (SELECT 1 FROM placements c WHERE c.parent_id = b.id${children})
     AND NOT EXISTS (SELECT 1 FROM block_tags WHERE block_id = b.id AND implied = 0)
     AND NOT EXISTS (SELECT 1 FROM block_properties WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_hidden_fields WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_template_declines WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_views WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_search_queries WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM block_trails WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM asset_widths WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM cover_positions WHERE block_id = b.id)
     AND NOT EXISTS (SELECT 1 FROM property_definitions WHERE id = b.id)
     AND NOT ${inFieldSql('b.id')}
     AND NOT EXISTS (SELECT 1 FROM block_links WHERE target = b.id)`

const BARE_ROW_SQL = bareRowSql('')

// Bare but for rows under it that are in the trash: bare once they move out.
const BARE_BUT_TRASHED_SQL = bareRowSql(' AND c.block_id NOT IN (SELECT block_id FROM trash)')

export function bareRow(ctx: Ctx, placementId: string, sql = BARE_ROW_SQL): RemovedRow | null {
  const row = statement(ctx.db, sql, { raw: true }).get(placementId) as
    | [string, string, ContentKind | null, number, number, string | null, string, number, number]
    | undefined
  if (row === undefined) return null
  return {
    block: { id: row[0], content: row[1], type: row[2], createdAt: row[3], updatedAt: row[4] },
    placement: { id: placementId, parentId: row[5], position: row[6], createdAt: row[7], isReference: row[8] !== 0 },
  }
}

/** `bareRow`, counting rows under it that are in the trash as no row: bare once they move out (`moveTrashedRowsOut`). */
export function bareRowButTrashed(ctx: Ctx, placementId: string): RemovedRow | null {
  return bareRow(ctx, placementId, BARE_BUT_TRASHED_SQL)
}

/**
 * A row taken away for good, made again as it was, in its place: its undo.
 * The session holds the whole row (`taken-rows.ts`); the receipt the window
 * keeps names it, and makes it from its own five columns only if none is held.
 */
export function restoreRemovedRow(ctx: Ctx, row: RemovedRow): void {
  assertNotShared(ctx, [row.block.id])
  assertSharedRowMade(ctx, row.placement.parentId)
  const { block, placement } = row
  if (pluckGet(ctx.db, 'SELECT 1 FROM blocks WHERE id = ?', block.id) !== undefined) {
    throw AppError.invalidInput(`The row is here already: ${block.id}`)
  }
  if (bringBackEmptied(ctx, block.id, 'swapped')) return
  statement(ctx.db, 'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    block.id,
    block.content,
    block.type,
    block.createdAt,
    block.updatedAt,
  )
  statement(ctx.db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)').run(
    placement.id,
    block.id,
    placement.parentId,
    placement.position,
    placement.createdAt,
    placement.isReference ? 1 : 0,
  )
  // Under a shared row, it is that node's row again (../org-sync/shared-blocks.ts).
  settleSharedAt(ctx.db, block.id, [placement.parentId])
  // The rows it held in the trash, back under it.
  for (const h of row.held ?? []) {
    statement(ctx.db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(block.id, h.position, h.placementId)
  }
  ctx.requestOrgSync()
}

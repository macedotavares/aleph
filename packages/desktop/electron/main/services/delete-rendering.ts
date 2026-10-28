// "Delete" on one rendering of a block (O7, docs/plans/o7-home-and-library.md).
//
// Decided here, once, by the Library filing rule (./library-filing.ts):
// another place remains, or the node is tagged, a property value uses it, or
// text elsewhere mentions it → only this placement goes, and a node left with
// no placement at all is filed in the Library; otherwise it was the node's
// last place outside the Library and the node goes to the trash. A top-level
// Library row is not deleted here: see ./library-dissolve.ts.
//
// A pin goes with the node's last place (docs/plans/library-out-of-paths.md,
// §5): a node kept in the Library alone is no longer pinned, and one the pin
// alone placed is filed in the Library.

import type { DeletedRendering, RemovedEmptyRow } from '@aleph/shared'
import { FAVORITES_BLOCK_ID } from '@aleph/shared'
import type { Ctx } from './context.js'
import { deleteDecision, fileIfUnplaced, placesOutsideLibrary } from './library-filing.js'
import { bareRow, removeForGood, removePlacement } from './placements.js'
import { trashBlock } from './trash.js'

/**
 * An empty row the caret left, taken away: for good when its text is empty
 * and it holds nothing else (`bareRow`), so the Trash keeps no blank row
 * (your answer of 2026-10-28); otherwise as a Delete takes it.
 */
export function removeEmptyRow(ctx: Ctx, placementId: string): RemovedEmptyRow {
  const row = bareRow(ctx, placementId)
  if (row !== null && row.block.content === '') {
    removeForGood(ctx, row)
    return { kind: 'removed', row }
  }
  return deleteRendering(ctx, placementId)
}

export function deleteRendering(ctx: Ctx, placementId: string): DeletedRendering {
  const decision = deleteDecision(ctx.db, placementId)
  if (decision.outcome === 'detach') {
    const isReference = ctx.db
      .prepare('SELECT is_reference FROM placements WHERE id = ?')
      .pluck()
      .get(placementId) === 1
    removePlacement(ctx, placementId)
    const unpinned = decision.parentId === FAVORITES_BLOCK_ID ? null : unpinIfPlaceless(ctx, decision.blockId)
    fileIfUnplaced(ctx.db, decision.blockId)
    return { kind: 'detached', isReference, unpinned }
  }
  trashBlock(ctx, decision.blockId)
  return { kind: 'trashed' }
}

/** Takes the node's pin off when it has no place outside the Library left. */
function unpinIfPlaceless(ctx: Ctx, blockId: string): { placementId: string; position: string } | null {
  if (placesOutsideLibrary(ctx.db, blockId) > 0) return null
  const pin = ctx.db
    .prepare('SELECT id, position FROM placements WHERE block_id = ? AND parent_id = ?')
    .get(blockId, FAVORITES_BLOCK_ID) as { id: string; position: string } | undefined
  if (pin === undefined) return null
  removePlacement(ctx, pin.id)
  return { placementId: pin.id, position: pin.position }
}

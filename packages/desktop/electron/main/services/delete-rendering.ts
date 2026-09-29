// "Delete" on one rendering of a block (O7, docs/plans/o7-home-and-library.md).
//
// Decided here, once, by the Library filing rule (./library-filing.ts):
// another place remains, or the node is tagged, a property value uses it, or
// text elsewhere mentions it → only this placement goes, and a node left with
// no placement at all is filed in the Library; otherwise it was the node's
// last place outside the Library and the node goes to the trash. A top-level
// Library row is not deleted here: see ./library-dissolve.ts.

import type { DeletedRendering } from '@aleph/shared'
import type { Ctx } from './context.js'
import { deleteDecision, fileIfUnplaced } from './library-filing.js'
import { removePlacement } from './placements.js'
import { trashBlock } from './trash.js'

export function deleteRendering(ctx: Ctx, placementId: string): DeletedRendering {
  const decision = deleteDecision(ctx.db, placementId)
  if (decision.outcome === 'detach') {
    const isReference = ctx.db
      .prepare('SELECT is_reference FROM placements WHERE id = ?')
      .pluck()
      .get(placementId) === 1
    removePlacement(ctx, placementId)
    fileIfUnplaced(ctx.db, decision.blockId)
    return { kind: 'detached', isReference }
  }
  trashBlock(ctx, decision.blockId)
  return { kind: 'trashed' }
}

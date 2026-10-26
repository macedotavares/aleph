// A row's gesture as the window made it (P4,
// docs/plans/p4-instant-row-move.md): the window has landed it in the lists
// it shows already, and here its ops run in one transaction, through the
// services that make each write today, so their upkeep stays theirs (the
// Library's filing, the tags' Fields, the template's copies, the org
// writer, the change set). The edit is refused whole, with nothing written,
// when a row it names isn't where the window found it, or a write puts a
// row somewhere other than where the window put it: the window then reads
// its lists again, and the row goes back.

import type { MoveOp, OutlineEdit, OutlineOp, ReifyOp } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'
import { movePlacement, reifyPlacementToWrapper } from './placements.js'

export function applyOutlineEdit(ctx: Ctx, edit: OutlineEdit): void {
  ctx.db.transaction(() => {
    for (const op of edit.ops) applyOp(ctx, op)
  })()
}

function applyOp(ctx: Ctx, op: OutlineOp): void {
  switch (op.kind) {
    case 'move':
      return applyMove(ctx, op)
    case 'reify':
      return applyReify(ctx, op)
  }
}

function applyReify(ctx: Ctx, op: ReifyOp): void {
  const at = ctx.db.prepare('SELECT block_id FROM placements WHERE id = ?').pluck().get(op.placementId) as string | undefined
  if (at !== op.canonicalId) throw AppError.invalidInput(`The clone changed since the edit was made: ${op.placementId}`)
  const made = reifyPlacementToWrapper(ctx, op.placementId, { wrapperId: op.wrapperId, at: op.at })
  // A node that is one link already is handed back as it is: the window
  // made a wrapper the main process doesn't, so the edit stands on nothing.
  if (made.block.id !== op.wrapperId || made.block.content !== op.content) {
    throw AppError.invalidInput(`The clone became another wrapper than the edit made: ${op.placementId}`)
  }
}

function applyMove(ctx: Ctx, op: MoveOp): void {
  const at = ctx.db.prepare('SELECT block_id, parent_id, position FROM placements WHERE id = ?').get(op.placementId) as
    | { block_id: string; parent_id: string | null; position: string }
    | undefined
  if (at === undefined || at.block_id !== op.blockId || at.parent_id !== op.from.parentId || at.position !== op.from.position) {
    throw AppError.invalidInput(`The row moved since the edit was made: ${op.placementId}`)
  }
  const placed = movePlacement(ctx, op.placementId, op.to.parentId, op.to.position)
  if (placed.parentId !== op.to.parentId || placed.position !== op.to.position) {
    throw AppError.invalidInput(`The row went somewhere else than the edit put it: ${op.placementId}`)
  }
}

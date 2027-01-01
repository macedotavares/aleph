// A connection's move of a node (`move_node` in `connection-tools.ts`): the ops its step writes, and the undo that
// puts the node back where it stood. A connection is the person's own hand (CLAUDE.md, rule 11), so a row it moves
// out of a shared node takes ids of its own as a gesture's does, and its undo takes them back before the row goes
// home (docs/plans/moved-out-row.md, decision 13).

import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, type ConnectionStep, type WorkspaceOp } from '@aleph/shared'
import { soleLinkTarget } from './canonical.js'
import type { Ctx } from './context.js'
import { moveTakesOut } from './taken-out.js'

/** What a connection's write answers: a line for each op, and the step a window keeps. */
interface Written {
  text: string
  step: ConnectionStep
}

/** The move of `id`, at its place `place`, to the `at` end of `to`'s rows, written by `write` with the step that undoes it. */
export function movedNode(
  ctx: Ctx,
  { id, place, to, at }: { id: string; place: string; to: string; at: 'first' | 'last' },
  write: (ops: { redo: WorkspaceOp[]; undo: WorkspaceOp[] }) => Written,
): Written {
  const db = ctx.db
  const was = db.prepare('SELECT parent_id, position FROM placements WHERE id = ?').get(place) as { parent_id: string; position: string }
  const before = db
    .prepare('SELECT block_id FROM placements WHERE parent_id = ? AND position < ? ORDER BY position DESC LIMIT 1')
    .pluck()
    .get(was.parent_id, was.position) as string | undefined
  // Read before the write, while the rows stand under their old ids: the pairs of old and new ids the undo takes back.
  const plan = moveTakesOut(db, place, id, to)
  const redo: WorkspaceOp[] = [{ op: 'move', id, from: was.parent_id, to, at }]
  const back = { from: to, to: was.parent_id, at: before === undefined ? ('first' as const) : { after: before } }
  const undo: WorkspaceOp[] = [plan === null ? { op: 'move', id, ...back } : { op: 'move', id: plan.takenOut.root[1], ...back, takeBack: plan.takenOut }]
  // A wrapper the move empties turns into its node's clone (`unwrapEmptied`): the undo takes the clone away and brings the wrapper back first.
  const stood = db
    .prepare('SELECT b.content, p.parent_id FROM blocks b JOIN placements p ON p.block_id = b.id WHERE b.id = ? AND p.parent_id NOT IN (?, ?)')
    .get(was.parent_id, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID) as { content: string; parent_id: string } | undefined
  const answer = write({ redo, undo })
  const node = stood === undefined ? null : soleLinkTarget(stood.content.trim())
  if (
    node !== null &&
    stood !== undefined &&
    db.prepare('SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').get(was.parent_id) === undefined
  ) {
    answer.step.undo = [...swappedBack(node, stood.parent_id, was.parent_id), ...undo]
  }
  return answer
}

/** A row swapped for a place of `node` under `parent`, made again: the place taken away, the row brought back. */
export function swappedBack(node: string, parent: string, row: string): WorkspaceOp[] {
  return [
    { op: 'remove', id: node, from: parent },
    { op: 'bring-back', id: row },
  ]
}

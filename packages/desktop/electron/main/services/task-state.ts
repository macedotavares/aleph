// A task's box set by a gesture: ticked, unticked, given or taken off, and the
// undo of what a tick did to the fields a tag maps the box onto (T9, O8).
//
// A tick takes a value of yours out of such a field (`tag-tasks.ts`), and the
// node it leaves goes by the rule of a value you remove (`trashLeftNode`): to
// the Trash, listed, with the row and the field it was in. `trash.ts` reaches
// `tag-tasks.ts`, so that module can't call the rule, and the tick stands here
// above both (docs/plans/task-tick-values.md, backlog #1858). Nothing under
// either imports this module.

import { ANCHOR_BLOCK_IDS, now as clockNow, type TaskFieldSnapshot, type TaskState, type TaskStateChange } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'
import { isCalendarBlock } from './calendar-blocks.js'
import { reconcileLibraryFilingOf } from './library-filing.js'
import { isSchemaBlock } from './schema-blocks.js'
import { applyBoxToFields, restoreFieldSnapshot, writeBox } from './tag-tasks.js'
import { repeatTask } from './task-repeat.js'
import { bringBackRemovedNode, trashLeftNode } from './value-removal.js'
import { assertNotShared } from './shared-guard.js'

/** What a box can hold, asked at run time too: a window's call and a connection's come from outside the types. */
const TASK_STATES: ReadonlySet<unknown> = new Set<TaskState | null>([null, 'todo', 'done'])

/** Only content with a place in the outline can be a task. */
function assertCanBeTask(ctx: Ctx, id: string, kind: string | null, placeCount: number): void {
  const { db } = ctx
  if (ANCHOR_BLOCK_IDS.has(id) || isCalendarBlock(db, id) || isSchemaBlock(db, id)) {
    throw AppError.invalidInput('only content can be a task')
  }
  if (kind !== null && kind !== '') throw AppError.invalidInput(`a ${kind} block cannot be a task`)
  if (placeCount === 0) throw AppError.invalidInput('a block with no place in the outline cannot be a task')
}

/**
 * Give a block a checkbox, tick or untick it, or take it off (`null`) (O8,
 * docs/plans/o8-task-blocks.md). Only content can be a task: anchors, the
 * calendar's years, months and days, schema blocks, search nodes, option
 * containers, and a block with no place in the outline (a value's block,
 * whose text lives on a drawer line) are refused. Returns the parents the
 * block sits under, whose counts of finished tasks just changed.
 */
export function setTaskState(
  ctx: Ctx,
  id: string,
  state: TaskState | null,
  /** The time the window ticked it, a tick at the key (P4). */
  at?: number,
): TaskStateChange {
  assertNotShared(ctx, [id])
  const { db } = ctx
  if (!TASK_STATES.has(state)) {
    throw AppError.invalidInput(`unknown task state: ${String(state)}`)
  }
  const row = db.prepare('SELECT kind FROM blocks WHERE id = ?').get(id) as { kind: string | null } | undefined
  if (row === undefined) throw AppError.notFound(id)
  const parents = db.prepare('SELECT DISTINCT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL').pluck().all(id) as string[]
  if (state !== null) assertCanBeTask(ctx, id, row.kind, parents.length)
  const now = at ?? clockNow()
  const before = (db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id) as TaskState | null) ?? null
  // A tick on a repeating task moves its dates on and leaves it to do, as
  // Emacs does (docs/plans/datetime.md, DT3): the box and its fields stay.
  const repeat = state === 'done' && before === 'todo' ? repeatTask(db, id, now) : null
  if (repeat !== null) {
    ctx.requestOrgSync()
    return { parents, fields: [], repeat }
  }
  const fields = db.transaction(() => {
    writeBox(db, id, state, now)
    // A tick or an untick sets the fields a tag maps the box onto (T9);
    // taking the box off sets none.
    return state !== null && state !== before ? setFields(ctx, id, state, now) : []
  })()
  ctx.requestOrgSync()
  return { parents, fields, repeat: null }
}

/** The fields the box sets, set, and the nodes they let go sent to the Trash: each field as it was, for the undo. */
function setFields(ctx: Ctx, id: string, state: TaskState, now: number): TaskFieldSnapshot[] {
  return applyBoxToFields(ctx.db, id, state, now).map(({ was, left }) => {
    const trashed = settleLeft(ctx, was, left)
    return trashed.length === 0 ? was : { ...was, trashed }
  })
}

/** The nodes `field` let go, each by the rule of a value you remove: filed again, and in the Trash when nothing else holds it. The ones that went there. */
function settleLeft(ctx: Ctx, field: TaskFieldSnapshot, nodes: readonly string[]): string[] {
  reconcileLibraryFilingOf(ctx, nodes)
  return nodes.filter((node) => trashLeftNode(ctx, node, { holderId: field.blockId, fieldId: field.propertyId, key: null }))
}

/**
 * Put fields back as snapshots found them: the undo of a tick (O8, T9). The
 * nodes the tick sent to the Trash come out of it, the node the tick made goes
 * for good, and a value typed in the field since goes to the Trash.
 */
export function restoreTaskFields(ctx: Ctx, snapshots: readonly TaskFieldSnapshot[]): void {
  const { db } = ctx
  const now = clockNow()
  db.transaction(() => {
    for (const snap of snapshots) {
      for (const node of snap.trashed ?? []) bringBackRemovedNode(ctx, node)
      settleLeft(ctx, snap, restoreFieldSnapshot(db, snap, now))
      // The nodes the field names again have one place more.
      reconcileLibraryFilingOf(
        ctx,
        snap.values.flatMap((v) => v.refBlockId ?? []),
      )
    }
  })()
  ctx.requestOrgSync()
}

// A node's home moved to the Shared node (docs/plans/shared-node.md,
// D8): the index's half of sharing a node, which the sharing service calls
// once the node's own document holds its rows.
//
// The Shared node is the home, in the index, of every node shared with other
// people: under Root, with a fixed id, in no sidebar and with no file of its
// own. A node placed under it is written in `shared/<its id>.org`, and each
// place it has in the outline becomes a link line. The Shared node is made
// with the first node shared, and stands last under Root.

import { randomUUID } from 'node:crypto'
import { SHARED_BLOCK_ID, SHARED_LABEL, startsSharedFile } from '@aleph/org'
import { ANCHOR_BLOCK_IDS, ROOT_BLOCK_ID, generateKeyBetween, now as clockNow } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { fillSharedBlocksSteps } from '../org-sync/shared-blocks.js'
import { isCalendarBlock } from './calendar-blocks.js'
import { AppError, type Ctx } from './context.js'
import { reconcileLibraryFiling } from './library-filing.js'
import { positionAfterLast } from './positions.js'
import { isSchemaBlock } from './schema-blocks.js'
import { sharedNodeOf } from './shared-guard.js'
import { runSteps } from './write-line.js'

/** The Shared node, made under Root when the index holds none. */
function ensureSharedNode(ctx: Ctx, now: number): void {
  const { db } = ctx
  statement(db, 'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(
    SHARED_BLOCK_ID,
    SHARED_LABEL,
    now,
    now,
  )
  if (statement(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(SHARED_BLOCK_ID, ROOT_BLOCK_ID) !== undefined) return
  statement(db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)').run(
    randomUUID(),
    SHARED_BLOCK_ID,
    ROOT_BLOCK_ID,
    positionAfterLast(db, ROOT_BLOCK_ID),
    now,
  )
}

/** A key for `nodeId` under the Shared node, where its id stands among the others': the order a load of the folder reads their files in. */
function positionById(ctx: Ctx, nodeId: string): string {
  const rows = statement(ctx.db, 'SELECT block_id, position FROM placements WHERE parent_id = ? ORDER BY position, rowid').all(SHARED_BLOCK_ID) as Array<{
    block_id: string
    position: string
  }>
  const next = rows.findIndex((r) => r.block_id > nodeId)
  const before = next === -1 ? rows.at(-1) : rows[next - 1]
  return generateKeyBetween(before?.position ?? null, next === -1 ? null : (rows[next]?.position ?? null))
}

/**
 * Move `nodeId`'s home to the Shared node: its heading, and each row whose
 * heading stands under it, are written in `shared/<its id>.org` from the next
 * save, its places in the outline are link lines, and its blocks join
 * `shared_blocks`. The blocks that joined. Refused for a block that can't be
 * a shared node: one that isn't there, an anchor, a year, a month or a day, a
 * tag or a property, one in the Trash, one whose id names no file, and a block
 * of a node shared already.
 */
export function moveHomeToShared(ctx: Ctx, nodeId: string): string[] {
  return ctx.db.transaction(() => runSteps(moveHomeToSharedSteps(ctx, nodeId)))()
}

/**
 * `moveHomeToShared` as a large write's steps (`write-line.ts`), for a node
 * of many rows (docs/plans/shared-node.md, step 6): the refusals and the
 * node's new place in the first step, then its blocks' walk and their rows in
 * `shared_blocks`, a place to pause every few dozen. Each yield gives 0: the
 * count is the share's, which knows it once this ends. The caller holds the
 * transaction the steps run in.
 */
export function* moveHomeToSharedSteps(ctx: Ctx, nodeId: string): Generator<number, string[], void> {
  const { db } = ctx
  if (statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(nodeId) === undefined) throw AppError.notFound(nodeId)
  // An anchor, a year, a month or a day, and a tag, a property or a tag's own rows keep their files.
  if (ANCHOR_BLOCK_IDS.has(nodeId) || nodeId === SHARED_BLOCK_ID || !startsSharedFile(nodeId) || isCalendarBlock(db, nodeId) || isSchemaBlock(db, nodeId)) {
    throw AppError.invalidInput('This node can’t be shared.')
  }
  if (statement(db, 'SELECT 1 FROM trash WHERE block_id = ?').get(nodeId) !== undefined) throw AppError.invalidInput('A node in the Trash can’t be shared.')
  if (sharedNodeOf(db, nodeId) !== null) throw AppError.invalidInput('This node is shared already.')
  const now = clockNow()
  ensureSharedNode(ctx, now)
  statement(db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)').run(
    randomUUID(),
    nodeId,
    SHARED_BLOCK_ID,
    positionById(ctx, nodeId),
    now,
  )
  // The Shared node is its home and no place: a node with one place in the outline is no clone, and leaves the Library.
  reconcileLibraryFiling(ctx, nodeId)
  const { joined } = yield* fillSharedBlocksSteps(db)
  statement(db, 'INSERT OR IGNORE INTO shared_nodes (node_id) VALUES (?)').run(nodeId)
  ctx.requestOrgSync()
  return joined
}

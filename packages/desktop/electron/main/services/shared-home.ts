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
import { ANCHOR_BLOCK_IDS, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, generateKeyBetween, now as clockNow } from '@aleph/shared'
import { holdStay, isTheirs, type SharedRoom } from '../db/shared-rows.js'
import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { fillSharedBlocks, fillSharedBlocksSteps } from '../org-sync/shared-blocks.js'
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
 * Where a node the index doesn't hold yet is made when its home is the Shared
 * node from the start: under the Shared node, made when the index holds none,
 * at the place its id gives it. A node another of this person's computers
 * joined is made there, and its places in the outline come from the
 * workspace's document (`../sharing/rows.ts`).
 */
export function sharedHomePlace(ctx: Ctx, nodeId: string): { parent: string; position: string } {
  ensureSharedNode(ctx, clockNow())
  return { parent: SHARED_BLOCK_ID, position: positionById(ctx, nodeId) }
}

/**
 * Move `nodeId`'s home to the Shared node: its heading, and each row whose
 * heading stands under it, are written in `shared/<its id>.org` from the next
 * save, its places in the outline are link lines, and its blocks join
 * `shared_blocks`. The blocks that joined. With `room`, the node's room is
 * written to `shared_rooms` in the same transaction, and its stay to
 * `shared_stays` (`holdStay`). Refused for a block that
 * can't be a shared node: one that isn't there, an anchor, a year, a month or
 * a day, a tag or a property, one in the Trash, one whose id names no file,
 * and a block of a node shared already.
 */
export function moveHomeToShared(ctx: Ctx, nodeId: string, room?: SharedRoom): string[] {
  return ctx.db.transaction(() => runSteps(moveHomeToSharedSteps(ctx, nodeId, room)))()
}

/**
 * The inverse of `moveHomeToShared`, for a node its owner stops sharing (docs/plans/shared-node.md, SN4 step 3): its
 * place under the Shared node goes, so its heading is written at its first place in the outline again and its file
 * leaves `shared/`, its blocks leave `shared_blocks`, and the index forgets its room. The caller holds the
 * transaction and has lifted the guard. The blocks that left. False for a node that isn't a shared node.
 */
export function moveHomeFromShared(ctx: Ctx, nodeId: string): string[] | false {
  const { db } = ctx
  if (sharedNodeOf(db, nodeId) !== nodeId) return false
  statement(db, 'DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(nodeId, SHARED_BLOCK_ID)
  // Its places in the outline are its own again: one alone is no clone, and the Library files it as any node.
  reconcileLibraryFiling(ctx, nodeId)
  const { left } = fillSharedBlocks(db)
  statement(db, 'DELETE FROM shared_nodes WHERE node_id = ?').run(nodeId)
  statement(db, 'DELETE FROM shared_rooms WHERE node_id = ?').run(nodeId)
  ctx.requestOrgSync()
  return left
}

/** What a row under a node being adopted is: the node's own, the workspace's own, or the workspace's own in the Trash. */
export type AdoptedRow = 'node' | 'own' | 'trashed'

/**
 * A node another of this person's computers shared, as the workspace's
 * document names it, given its home under the Shared node in this index too
 * (docs/plans/shared-node.md, D11, as built): the document's applier calls
 * it in the transaction that takes the room's row, before it reads which
 * records the take left out, so the node's rows stay in this index, as its
 * shared node's document's to keep (D5).
 *
 * `rowIs` says what each row under the node is. One the workspace's document
 * keeps no record of is the node's (`node`). One it still keeps a record of
 * is the workspace's own (`own`): a row moved out before the share, in a take
 * that brings both, or one made on this computer before it heard of the
 * share. Its place under the node goes, since a shared node takes no new row
 * yet (D41), and it stays out of the shared node. One in the Trash keeps its
 * place, as on the computer that shared, and nothing under it is read
 * (`trashed`): the caller has put it in this index's Trash by then. The rows taken out, for the caller to file. False for a node
 * this index can't share: one it doesn't hold, one in the Trash, one shared
 * already.
 */
export function adoptSharedNode(db: Database, nodeId: string, rowIs: (id: string) => AdoptedRow): string[] | false {
  const ctx: Ctx = { db, requestOrgSync: () => undefined }
  if (statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(nodeId) === undefined) return false
  if (statement(db, 'SELECT 1 FROM trash WHERE block_id = ?').get(nodeId) !== undefined) return false
  if (sharedNodeOf(db, nodeId) !== null) return false
  const out = unplaceOwnRows(db, nodeId, rowIs)
  try {
    runSteps(moveHomeToSharedSteps(ctx, nodeId))
  } catch (error) {
    // why: a block that can't be a shared node (an anchor, a day, a tag) is left as this index holds it; the room's row stands, and the sharing service finds no node to follow it for.
    if (error instanceof AppError) return false
    throw error
  }
  return out
}

/** The places under `nodeId` of the rows `rowIs` calls the workspace's own, taken away; the rows. Rows under one in the Trash are not read. */
function unplaceOwnRows(db: Database, nodeId: string, rowIs: (id: string) => AdoptedRow): string[] {
  const below = statement(db, 'SELECT id, block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid')
  const unplace = statement(db, 'DELETE FROM placements WHERE id = ?')
  const out: string[] = []
  const seen = new Set<string>([nodeId])
  const walk = [nodeId]
  for (let parent = walk.pop(); parent !== undefined; parent = walk.pop()) {
    for (const { id, block_id: child } of below.all(parent) as Array<{ id: string; block_id: string }>) {
      if (seen.has(child)) continue
      const is = rowIs(child)
      if (is === 'own') {
        unplace.run(id)
        out.push(child)
      } else if (is === 'node') {
        seen.add(child)
        walk.push(child)
      }
    }
  }
  return out
}

/**
 * `moveHomeToShared` as a large write's steps (`write-line.ts`), for a node
 * of many rows (docs/plans/shared-node.md, step 6): the refusals and the
 * node's new place in the first step, then its blocks' walk and their rows in
 * `shared_blocks`, a place to pause every few dozen. Each yield gives 0: the
 * count is the share's, which knows it once this ends. The caller holds the
 * transaction the steps run in.
 */
export function* moveHomeToSharedSteps(ctx: Ctx, nodeId: string, room?: SharedRoom): Generator<number, string[], void> {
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
  // A node made under the Shared node (`sharedHomePlace`) is at home already.
  if (statement(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(nodeId, SHARED_BLOCK_ID) === undefined) {
    statement(db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)').run(
      randomUUID(),
      nodeId,
      SHARED_BLOCK_ID,
      positionById(ctx, nodeId),
      now,
    )
  }
  // The Shared node is its home and no place: a node with one place in the outline is no clone, and leaves the Library.
  reconcileLibraryFiling(ctx, nodeId)
  const { joined } = yield* fillSharedBlocksSteps(db)
  statement(db, 'INSERT OR IGNORE INTO shared_nodes (node_id) VALUES (?)').run(nodeId)
  // The room's row, and the stay it names as the person's, which their other computers follow (docs/plans/accepted-stay.md).
  if (room !== undefined) holdStay(db, nodeId, room)
  // Nor is the Library a place of a node someone else shared, which a stub a load filed there leaves: from a take that
  // brings its room, or from the sharing service (docs/plans/network-1-people.md, 1b.1, point 9).
  if (isTheirs(db, nodeId)) statement(db, 'DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(nodeId, LIBRARY_BLOCK_ID)
  ctx.requestOrgSync()
  return joined
}

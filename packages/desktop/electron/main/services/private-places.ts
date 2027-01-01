// The places a shared node's list keeps for nodes this person doesn't have (`private_places`,
// docs/plans/private-rows.md): the grey "private node" rows. They hold no block, so nothing that counts, searches or
// exports sees them. The positions of new rows do (`./positions.ts`).

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { now as clockNow } from '@aleph/shared'
import { statement } from '../db/statements.js'

/** A private place under a parent: the node it stands for and where it stands. */
interface PrivatePlace {
  block_id: string
  position: string
}

/**
 * Whether a node has a home: its block is in the index, and it has a place under a parent or is in the Trash. `id` is
 * the SQL that gives the node's id.
 */
const homed = (id: string): string =>
  `EXISTS (SELECT 1 FROM blocks b WHERE b.id = ${id} AND (` +
  'EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id AND p.parent_id IS NOT NULL) ' +
  'OR EXISTS (SELECT 1 FROM trash t WHERE t.block_id = b.id)))'

const HAS_HOME = `SELECT ${homed('?')}`

/** The private places whose node has a home by now and is out of the Trash, under a parent the index holds. */
const ARRIVED =
  'SELECT q.parent_id, q.block_id, q.position FROM private_places q ' +
  `WHERE EXISTS (SELECT 1 FROM blocks WHERE id = q.parent_id) AND ${homed('q.block_id')} AND q.block_id NOT IN (SELECT block_id FROM trash)`

/** Whether the index holds a private place at all, so a workspace with none pays for nothing more. */
export function anyPrivate(db: Database): boolean {
  return statement(db, 'SELECT 1 FROM private_places LIMIT 1').get() !== undefined
}

/** The private places under `parentId` in position order, while the parent is a row of a shared node. */
export function privateUnder(db: Database, parentId: string): PrivatePlace[] {
  return statement(
    db,
    'SELECT block_id, position FROM private_places WHERE parent_id = ? ' +
      'AND EXISTS (SELECT 1 FROM shared_blocks s WHERE s.block_id = private_places.parent_id) ORDER BY position, block_id',
  ).all(parentId) as PrivatePlace[]
}

/**
 * How many private places the list of the block `id` names keeps, as a column of a read of blocks: `id` is the SQL that
 * gives the block's id. Zero for a row of no shared node, as `privateUnder` lists none there.
 */
export const privateCountSql = (id: string): string =>
  `(SELECT COUNT(*) FROM private_places q WHERE q.parent_id = ${id} AND EXISTS (SELECT 1 FROM shared_blocks s WHERE s.block_id = q.parent_id))`

/** The private place of `blockId` under `parentId`, made or moved to `position`. */
export function putPrivate(db: Database, parentId: string, blockId: string, position: string): void {
  statement(
    db,
    'INSERT INTO private_places (parent_id, block_id, position) VALUES (?, ?, ?) ' +
      'ON CONFLICT(parent_id, block_id) DO UPDATE SET position = excluded.position',
  ).run(parentId, blockId, position)
}

export function dropPrivate(db: Database, parentId: string, blockId: string): void {
  statement(db, 'DELETE FROM private_places WHERE parent_id = ? AND block_id = ?').run(parentId, blockId)
}

export function hasHome(db: Database, blockId: string): boolean {
  return statement(db, HAS_HOME, { pluck: true }).get(blockId) === 1
}

/**
 * Each private place whose node has a home by now, turned into an ordinary place at the same position, unless its
 * parent holds the node already. It waits for the home: were this the node's only place, the shared list would be its
 * oldest one, so its text would be written into the shared file and sent to the members. A node that arrived in the
 * Trash waits too: a place of it there would read as one this person took out of the list. The nodes that arrived.
 */
export function settleArrived(db: Database): string[] {
  if (!anyPrivate(db)) return []
  const arrived = statement(db, ARRIVED).all() as Array<PrivatePlace & { parent_id: string }>
  const place = statement(
    db,
    `INSERT INTO placements (id, block_id, parent_id, position, created_at)
     SELECT @id, @block_id, @parent_id, @position, @now
      WHERE NOT EXISTS (SELECT 1 FROM placements WHERE block_id = @block_id AND parent_id = @parent_id)`,
  )
  const now = clockNow()
  for (const row of arrived) {
    place.run({ ...row, id: randomUUID(), now })
    dropPrivate(db, row.parent_id, row.block_id)
  }
  return [...new Set(arrived.map((row) => row.block_id))]
}

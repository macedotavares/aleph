// The lines a shared node's file holds to nodes this folder lacks (docs/plans/private-rows.md): each is the grey
// "private node" row's line, `* [[id:<uuid>][private node]]`, and nothing in the folder says what the node is.
//
// A load and a reload place every line they read, and a place with no block is counted by the lists and written back
// as an empty heading. So each such place under a shared row is moved to `private_places` at its position, before any
// pass that reads places. A node the folder has by the end, such as the stub a text of the person's own makes of its
// link, takes its place again as any node does (`settleArrived`).

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { settleArrived } from '../services/private-places.js'
import { fillSharedBlocks } from './shared-blocks.js'

/** The places under a shared row whose block the index doesn't hold: read from the shared blocks, so a workspace that shares nothing reads none. */
const LACKED = 'FROM shared_blocks s CROSS JOIN placements p ON p.parent_id = s.block_id WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE b.id = p.block_id)'

/** `shared_blocks` as the places stand (`fillSharedBlocks`), and the lines to nodes the folder lacks kept as private places. */
export function settleSharedAtLoad(db: Database): void {
  fillSharedBlocks(db)
  statement(db, `INSERT OR REPLACE INTO private_places (parent_id, block_id, position) SELECT p.parent_id, p.block_id, p.position ${LACKED}`).run()
  statement(db, `DELETE FROM placements WHERE id IN (SELECT p.id ${LACKED})`).run()
  settleArrived(db)
}

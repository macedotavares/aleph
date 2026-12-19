// A node's edited time covers its own text and its fields (docs/plans/row-ids-and-times.md):
// adding, replacing, removing or reordering a field's value, or typing in a
// value of its own, is an edit of the node that holds the field, so "Date
// edited" sorts it up (backlog #1664). Loads write times from the files and never call these.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'

/** The node holding the field row `fieldRowId` was edited at `now`. */
export function touchFieldOwner(db: Database, fieldRowId: string, now: number): void {
  statement(db, 'UPDATE blocks SET updated_at = ? WHERE id = (SELECT block_id FROM block_properties WHERE id = ?)').run(now, fieldRowId)
}

/** The nodes holding a value that is `valueBlockId`'s alone (placed nowhere) were edited at `now`: its text is theirs. */
export function touchOwnersOfOwnValue(db: Database, valueBlockId: string, now: number): void {
  // The placement check goes first and alone: a node placed somewhere is the usual case, and the holders'
  // scan below visits every value naming it, which a rename of a widely used node must not pay for.
  if (statement(db, 'SELECT 1 FROM placements WHERE block_id = ?').pluck().get(valueBlockId) !== undefined) return
  statement(
    db,
    'UPDATE blocks SET updated_at = ? WHERE id IN (' +
      'SELECT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ' +
      'WHERE v.ref_block_id = ?)',
  ).run(now, valueBlockId)
}

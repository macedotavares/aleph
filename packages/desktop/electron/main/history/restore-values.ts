// The values a node's properties hold, as History's Restore reads them
// (backlog #96, docs/plans/restore-through-properties.md).
//
// A value lives in its property when its node has no row of its own: the
// restore walks to it as to a row. A property names a node that has a row
// elsewhere: that node is its own, and never written. A value is written as
// its line when the file gives it no id (a date, text holding a link): it is
// compared by its text, since a load gives its node a new id each time.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { DocumentReader } from '../document/reader.js'

/** One reader an index: `ownLine` keeps nothing between reads. */
const readers = new WeakMap<Database, DocumentReader>()

/** The line a value's node is written as, with no id of its own; null for a node the file writes with its id. */
function lineOf(db: Database, id: string): string | null {
  let reader = readers.get(db)
  if (reader === undefined) {
    reader = new DocumentReader(db)
    readers.set(db, reader)
  }
  return reader.ownLine(id)
}

/** A property row's values as the file writes them: [label, id or { line }, position]. */
export function valuesSignature(db: Database, propertyRowId: string): unknown[] {
  const rows = statement(db, 'SELECT value, ref_block_id AS ref, position FROM block_property_values WHERE property_id = ? ORDER BY position').all(
    propertyRowId,
  ) as Array<{ value: string; ref: string | null; position: number }>
  return rows.map((r) => {
    const line = r.ref === null ? null : lineOf(db, r.ref)
    return [r.value, line === null ? r.ref : { line }, r.position]
  })
}

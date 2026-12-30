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
import { hasRowSql } from '../services/node-places.js'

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

/** A node a property holds: `lives` when it has no row of its own and is no line. */
interface HeldValue {
  ref: string
  line: string | null
  lives: boolean
}

const VALUES_OF_SQL = `SELECT v.ref_block_id AS ref, bp.property_id AS field, NOT ${hasRowSql('v.ref_block_id')} AS unplaced
  FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
  WHERE bp.block_id = ? AND v.ref_block_id IS NOT NULL
  ORDER BY bp.key, v.position`

/** The nodes `holder`'s properties name, each once, by key then position. `field` leaves a property out. */
export function valuesOf(db: Database, holder: string, field: (propertyId: string | null) => boolean): HeldValue[] {
  const rows = statement(db, VALUES_OF_SQL).all(holder) as Array<{ ref: string; field: string | null; unplaced: number }>
  const seen = new Set<string>()
  const out: HeldValue[] = []
  for (const r of rows) {
    if (seen.has(r.ref) || !field(r.field)) continue
    seen.add(r.ref)
    const line = lineOf(db, r.ref)
    out.push({ ref: r.ref, line, lives: r.unplaced === 1 && line === null })
  }
  return out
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

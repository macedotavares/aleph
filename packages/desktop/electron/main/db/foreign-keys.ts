// A table's foreign keys, as the index's schema declares them: what the
// devices' applier checks a settings row against before it writes one
// (`document/applier.ts`), so a row naming a block the index doesn't hold is
// left out.

import type { Database } from 'better-sqlite3'
import { statement } from './statements.js'

/** A settings table's foreign key: the column, the row it names, and whether a delete of that row sets it null. */
export interface ForeignKey {
  column: string
  parent: string
  parentColumn: string
  setNull: boolean
}

/** A table's foreign keys, as the schema declares them. */
export function foreignKeys(db: Database, table: string): ForeignKey[] {
  const keys = statement(db, `SELECT "from" AS col, "table" AS parent, "to" AS parentCol, on_delete AS onDelete FROM pragma_foreign_key_list(?)`).all(
    table,
  ) as Array<{
    col: string
    parent: string
    parentCol: string
    onDelete: string
  }>
  return keys.map((k) => ({ column: k.col, parent: k.parent, parentColumn: k.parentCol, setNull: k.onDelete === 'SET NULL' }))
}

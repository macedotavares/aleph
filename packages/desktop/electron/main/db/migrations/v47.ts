// V47: Created and Last edited are no longer types of their own
// (docs/plans/system-variables.md, 2026-10-13). A field showing the block's
// time is a Date set by a system variable, the definition's `:SET_BY:`.
// Rows typed `created` or `edited` become `date`, set by the same name;
// the file's next save writes the new shape.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v47(db: Database): void {
  addColumnIfMissing(db, 'property_definitions', 'set_by', 'ALTER TABLE property_definitions ADD COLUMN set_by TEXT;')
  db.exec("UPDATE property_definitions SET set_by = type, type = 'date' WHERE type IN ('created', 'edited');")
}

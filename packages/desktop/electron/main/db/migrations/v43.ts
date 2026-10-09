// V43: a field's default (FD4, docs/plans/fields.md), the definition's
// `:DEFAULT:`: `today`, an option's link, or text, as the drawer holds it.
// Rebuilt from the file at every load.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v43(db: Database): void {
  addColumnIfMissing(db, 'property_definitions', 'default_value', 'ALTER TABLE property_definitions ADD COLUMN default_value TEXT;')
}

// V47: a definition's `:SET_BY:` (docs/plans/system-variables.md,
// 2026-10-13): the system variable a Date field shows live. Rebuilt from the
// file at every load.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v47(db: Database): void {
  addColumnIfMissing(db, 'property_definitions', 'set_by', 'ALTER TABLE property_definitions ADD COLUMN set_by TEXT;')
}

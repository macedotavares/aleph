// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v17(db: Database): void {
  // V17 is unused — the Stage 3 redesign made options the property def's child
  // placements — but the column is kept to avoid re-migration churn.
  addColumnIfMissing(
    db,
    'property_definitions',
    'options',
    'ALTER TABLE property_definitions ADD COLUMN options TEXT DEFAULT NULL;',
  )
}

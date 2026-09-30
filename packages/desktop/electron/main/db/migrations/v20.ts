// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v20(db: Database): void {
  addColumnIfMissing(
    db,
    'property_definitions',
    'suggest_saved',
    'ALTER TABLE property_definitions ADD COLUMN suggest_saved INTEGER NOT NULL DEFAULT 1;',
  )
}

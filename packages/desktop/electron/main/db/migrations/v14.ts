// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v14(db: Database): void {
  // V14-V18: column probes, safe to run on every startup.
  addColumnIfMissing(
    db,
    'placements',
    'is_reference',
    'ALTER TABLE placements ADD COLUMN is_reference INTEGER NOT NULL DEFAULT 0;',
  )
}

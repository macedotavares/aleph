// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v18(db: Database): void {
  // V18: required is per-TAG, not per-definition: due-date can be required for
  // #task and optional for #project.
  addColumnIfMissing(
    db,
    'tag_properties',
    'required',
    'ALTER TABLE tag_properties ADD COLUMN required INTEGER NOT NULL DEFAULT 0;',
  )
}

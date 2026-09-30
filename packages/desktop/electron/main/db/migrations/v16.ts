// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v16(db: Database): void {
  addColumnIfMissing(
    db,
    'blocks',
    'template_source_id',
    'ALTER TABLE blocks ADD COLUMN template_source_id TEXT;',
  )
}

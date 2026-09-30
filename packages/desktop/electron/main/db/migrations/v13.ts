// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import * as schema from '../schema.js'
import { addColumnIfMissing } from './support.js'

export function v13(db: Database, version: number): void {
  if (version < 13) {
    db.exec(schema.V13_MIGRATION)
    addColumnIfMissing(db, 'blocks', 'kind', 'ALTER TABLE blocks ADD COLUMN kind TEXT;')
  }
  // Unconditional repair for the same reason.
  db.exec(schema.V13_MIGRATION)
  addColumnIfMissing(db, 'blocks', 'kind', 'ALTER TABLE blocks ADD COLUMN kind TEXT;')
}

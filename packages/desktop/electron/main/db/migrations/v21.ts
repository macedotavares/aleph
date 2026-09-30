// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v21(db: Database): void {
  // V21: a block's note (O6), the body text under its heading. Empty is "no
  // note", so every existing block starts without one.
  addColumnIfMissing(db, 'blocks', 'note', "ALTER TABLE blocks ADD COLUMN note TEXT NOT NULL DEFAULT '';")
}

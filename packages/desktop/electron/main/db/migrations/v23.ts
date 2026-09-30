// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v23(db: Database): void {
  // V23: when a task was ticked (O8b), epoch ms, kept as Org's `CLOSED:`
  // line. NULL on anything that isn't a done task, and on a task ticked
  // before this existed.
  addColumnIfMissing(db, 'blocks', 'closed_at', 'ALTER TABLE blocks ADD COLUMN closed_at INTEGER;')
}

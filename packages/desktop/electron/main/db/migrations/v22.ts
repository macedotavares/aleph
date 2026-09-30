// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v22(db: Database): void {
  // V22: a block's task state (O8): NULL on a plain block, 'todo' or 'done'
  // on a task. Every existing block starts plain.
  addColumnIfMissing(db, 'blocks', 'task_state', 'ALTER TABLE blocks ADD COLUMN task_state TEXT;')
}

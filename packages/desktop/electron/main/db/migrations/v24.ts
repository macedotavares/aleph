// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v24(db: Database): void {
  // V24: the rest of Org's planning line, `SCHEDULED:` and `DEADLINE:` as
  // Emacs wrote them, so the next save keeps them where Emacs reads them
  // (docs/plans/emacs-org-file.md, change 2). NULL on nearly every block.
  addColumnIfMissing(db, 'blocks', 'planning', 'ALTER TABLE blocks ADD COLUMN planning TEXT;')
}

// V40: when a repeating task was last done (docs/plans/datetime.md, DT3),
// its `:LAST_REPEAT:` line, epoch ms. Rebuilt from the file at every load.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v40(db: Database): void {
  addColumnIfMissing(db, 'blocks', 'last_repeat', 'ALTER TABLE blocks ADD COLUMN last_repeat INTEGER;')
}

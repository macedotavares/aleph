// V37: a node's other names (docs/plans/other-names.md), its `:ALIASES:`
// line: a JSON array of strings, NULL when it has none. The partial index
// lists the few blocks that have some, which is all the pickers and
// unlinked mentions read.

import type { Database } from 'better-sqlite3'
import { addColumnIfMissing } from './support.js'

export function v37(db: Database): void {
  addColumnIfMissing(db, 'blocks', 'aliases', 'ALTER TABLE blocks ADD COLUMN aliases TEXT;')
  db.exec('CREATE INDEX IF NOT EXISTS idx_blocks_aliases ON blocks(id) WHERE aliases IS NOT NULL;')
}

// The columns a search node's clause looks blocks up by (EA5,
// docs/plans/ea5-statements-that-read-what-they-need.md): a kind, a task's
// state, when a block was made and when a task was done. A query gathers its
// candidates from one of them where it walked every block.

import type { Database } from 'better-sqlite3'

export function v16(db: Database): void {
  db.exec(`
    CREATE INDEX idx_blocks_kind ON blocks(kind) WHERE kind IS NOT NULL;
    CREATE INDEX idx_blocks_task_state ON blocks(task_state) WHERE task_state IS NOT NULL;
    CREATE INDEX idx_blocks_created_at ON blocks(created_at);
    CREATE INDEX idx_blocks_closed_at ON blocks(closed_at) WHERE closed_at IS NOT NULL;
  `)
}

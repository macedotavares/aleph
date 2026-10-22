// The trash holds every row under a trashed block (EA4,
// docs/plans/ea4-trash-from-the-index.md): each trash row names the entry it
// went with, `root_id`, NULL for an entry of its own. A row that hangs only
// under a trashed block is the trash's too, so every statement that leaves
// the trash out leaves it out (`services/trash-held.ts`).

import type { Database } from 'better-sqlite3'

export function v12(db: Database): void {
  db.exec('ALTER TABLE trash ADD COLUMN root_id TEXT')
  db.exec('CREATE INDEX idx_trash_root ON trash(root_id)')
}

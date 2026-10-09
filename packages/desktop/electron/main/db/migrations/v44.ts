// V44: the trash list without its foreign key to `blocks` (TV1,
// docs/plans/trash-view.md). Since TV1 the list keeps a trashed block's id
// and time after the next open drops its rows, and the Trash view reads the
// block back from history. A row naming a block the index no longer holds
// is the list working, and an undo that writes one back (history's restore,
// with foreign keys on) has to be able to. Rebuilt the way SQLite's
// documentation gives for a change ALTER can't make.

import type { Database } from 'better-sqlite3'

export function v44(db: Database): void {
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'trash'").pluck().get() as
    | string
    | undefined
  if (sql === undefined || !/REFERENCES/i.test(sql)) return
  const fk = db.pragma('foreign_keys', { simple: true }) as number
  db.pragma('foreign_keys = OFF')
  // The views that read `trash` keep naming it through the rename.
  db.pragma('legacy_alter_table = ON')
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE trash_v44 (
          block_id   TEXT PRIMARY KEY,
          trashed_at INTEGER NOT NULL
        );
        INSERT INTO trash_v44 (block_id, trashed_at) SELECT block_id, trashed_at FROM trash;
        DROP TABLE trash;
        ALTER TABLE trash_v44 RENAME TO trash;
        CREATE INDEX IF NOT EXISTS idx_trash_trashed_at ON trash(trashed_at);
      `)
    })()
  } finally {
    db.pragma('legacy_alter_table = OFF')
    if (fk === 1) db.pragma('foreign_keys = ON')
  }
}

// The workspace's settings in the index (EA13c, docs/plans/ea13-devices-in-sync.md,
// §9): a row a setting, by its path, which the document between your devices
// keeps a row a leaf. `.aleph/settings.json` is their copy in the folder,
// written by the computer that writes the files.

import type { Database } from 'better-sqlite3'

export function v23(db: Database): void {
  db.exec(`
    CREATE TABLE workspace_settings (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    ) WITHOUT ROWID;
  `)
}

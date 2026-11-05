// The files a computer that doesn't write them renders otherwise than the
// folder holds (EA13b, docs/plans/ea13-devices-in-sync.md, §6): its saves go
// into its log alone, and it writes these once it holds the role.

import type { Database } from 'better-sqlite3'

export function v22(db: Database): void {
  db.exec(`
    CREATE TABLE org_files_ahead (
      path TEXT PRIMARY KEY
    ) WITHOUT ROWID;
  `)
}

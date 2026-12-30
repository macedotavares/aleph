// The mark each file last came in with from outside Aleph (backlog #1855,
// docs/plans/outside-edit-merge.md): an editor saving twice from one buffer
// carries the same old mark both times, so the second save is read against
// the first, the version it started from. A rebuilt index starts with none.

import type { Database } from 'better-sqlite3'

export function v74(db: Database): void {
  db.exec(`
    CREATE TABLE org_files_outside (
      path TEXT PRIMARY KEY,
      mark TEXT NOT NULL,
      blob TEXT NOT NULL
    ) WITHOUT ROWID;
  `)
}

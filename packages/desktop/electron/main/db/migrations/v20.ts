// The folder of org files (EA12a, docs/plans/ea12-the-folder-of-org-files.md):
// what the index knows of each file a write put in the workspace folder, by
// its path inside it: its text's git blob id, which History's trees name
// too, and the file's size and time once written. `org_file_state` keeps the
// folder's own record: the hash of every file's, whether the index holds an
// edit the files lack, and the load that built it.

import type { Database } from 'better-sqlite3'

export function v20(db: Database): void {
  db.exec(`
    CREATE TABLE org_files (
      path TEXT PRIMARY KEY,
      blob TEXT NOT NULL,
      size INTEGER NOT NULL,
      mtime_ms REAL NOT NULL
    );
  `)
}

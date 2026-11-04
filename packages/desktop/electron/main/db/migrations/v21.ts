// The zone the index read the files' times in (docs/plans/home-time-zone.md):
// the workspace's home zone at the load that built it. Every render writes
// the times in it, and an open whose home zone is another builds the index
// again. An index with none was read in the Mac's zone.

import type { Database } from 'better-sqlite3'

export function v21(db: Database): void {
  db.exec(`
    CREATE TABLE index_zone (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      zone TEXT NOT NULL
    );
  `)
}

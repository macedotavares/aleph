// V30: what the index knows about the org file (P1,
// docs/plans/p1-index-outlives-launch.md). The index outlives the launch, so
// it records the text Aleph last wrote to the file: its hash and size, when,
// the build that wrote it, and whether the index has changed since. A launch
// that finds the file as recorded opens the index with no load.
//
// `org_unwritten` holds the blocks that write left out of the file (a
// trashed block and what hung only under it, an empty calendar day). The
// next load of the file would not have them, so the next open drops them.
//
// Neither table is rebuilt from the file: they describe it.

import type { Database } from 'better-sqlite3'

export function v30(db: Database): void {
  db.exec(
    'CREATE TABLE IF NOT EXISTS org_file_state (' +
      'id INTEGER PRIMARY KEY CHECK (id = 1), ' +
      'sha256 TEXT NOT NULL, size INTEGER NOT NULL, written_at INTEGER NOT NULL, ' +
      'dirty INTEGER NOT NULL DEFAULT 0, build TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS org_unwritten (block_id TEXT PRIMARY KEY);',
  )
}

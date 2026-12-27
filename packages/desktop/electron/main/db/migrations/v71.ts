import type { Database } from 'better-sqlite3'

// The record of each file in `.aleph/` gains the file's size and time
// (backlog #1423, docs/plans/files-kept-online-only.md), as `org_files`
// records an org file's. A file whose size and time are its record's isn't
// read at an open, here or online only: the index holds what it says. A row
// from before has neither, which means "read it once".
export function v71(db: Database): void {
  db.exec(`
    ALTER TABLE aleph_file_state ADD COLUMN size INTEGER;
    ALTER TABLE aleph_file_state ADD COLUMN mtime_ms REAL;
  `)
}

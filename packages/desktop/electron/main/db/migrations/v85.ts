// A mark of a row moved out of a shared node is an entry of its own, with room for where the row left
// (docs/plans/taken-out-marks.md): each take-out takes a fresh `id`, so a delete of an earlier mark can't take a later
// one, and `point` holds the version of the node's document that holds the drop, empty until a computer of the person
// stamps it.
//
// Nothing is copied: v82's rows came from stage builds alone.

import type { Database } from 'better-sqlite3'

export function v85(db: Database): void {
  db.exec(`
    DROP TABLE shared_taken_out;
    CREATE TABLE shared_taken_out (
      node_id TEXT NOT NULL,
      block_id TEXT NOT NULL,
      id TEXT NOT NULL,
      taken_at INTEGER NOT NULL,
      point TEXT,
      PRIMARY KEY (node_id, block_id, id)
    ) WITHOUT ROWID;
  `)
}

// The rows a person moved out of a shared node (docs/plans/moved-out-row.md, sections 6.3 and 6.9). A row that leaves a
// shared node takes ids of its own, and `shared_taken_out` holds a row for each one they moved out, keyed by the node
// and the moved row's old id. The workspace's document carries the table, which is how the person's other computers
// learn that the old ids are to leave them.
//
// Nothing is copied into it: a row that left a node before this version keeps its id.

import type { Database } from 'better-sqlite3'

export function v82(db: Database): void {
  db.exec(`
    CREATE TABLE shared_taken_out (
      node_id TEXT NOT NULL,
      block_id TEXT NOT NULL,
      taken_at INTEGER NOT NULL,
      PRIMARY KEY (node_id, block_id)
    ) WITHOUT ROWID;
  `)
}

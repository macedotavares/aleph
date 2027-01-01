// How a person's computers tell each other which stays of a shared node they hold (docs/plans/accepted-stay.md, 6.2
// and 6.4). `shared_stays` holds a row for each stay the person accepted, or for stay 0 each node they shared, and
// `shared_stays_ended` a row for each stay that ended for them, with whether they chose it. Both are keyed by the node,
// the room and the stay, so rows of two stays never meet under one key in the workspace's document, which carries
// both tables. `shared_rooms` stays this computer's own.
//
// Nothing is copied into them: the sharing service writes a node's stay with its next write of the node's room, which
// happens each time a node it holds opens.

import type { Database } from 'better-sqlite3'

export function v81(db: Database): void {
  db.exec(`
    CREATE TABLE shared_stays (
      node_id TEXT NOT NULL,
      room TEXT NOT NULL,
      stay INTEGER NOT NULL,
      relay TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      owner TEXT,
      theirs INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (node_id, room, stay)
    ) WITHOUT ROWID;
    CREATE TABLE shared_stays_ended (
      node_id TEXT NOT NULL,
      room TEXT NOT NULL,
      stay INTEGER NOT NULL,
      by_choice INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (node_id, room, stay)
    ) WITHOUT ROWID;
  `)
}

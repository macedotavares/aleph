// The stay of a shared node a computer holds (docs/plans/accepted-stay.md, 6.4): `shared_rooms` gains the number of the
// grant that began this person's membership of the node, 0 for a node they share. Every row the table holds already
// takes 0. No file holds the table, so a load leaves it as v76 does, empty.

import type { Database } from 'better-sqlite3'

export function v80(db: Database): void {
  db.exec('ALTER TABLE shared_rooms ADD COLUMN stay INTEGER NOT NULL DEFAULT 0')
}

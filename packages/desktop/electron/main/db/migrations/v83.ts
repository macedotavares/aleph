// Where a shared node's list holds a node this person doesn't have, a grey "private node" row stands
// (docs/plans/private-rows.md). `private_places` holds each such place: its list's parent, the missing node's id and its
// position, in the same key space as `placements`, so "before the private row" and "after it" are different places.
//
// It is a table of its own: a made-up block would reach the Library, search and the Graph, and a placement with no
// block breaks its foreign key and is counted.

import type { Database } from 'better-sqlite3'

export function v83(db: Database): void {
  db.exec(`
    CREATE TABLE private_places (
      parent_id TEXT NOT NULL,
      block_id TEXT NOT NULL,
      position TEXT NOT NULL,
      PRIMARY KEY (parent_id, block_id)
    ) WITHOUT ROWID;
    CREATE INDEX idx_private_places_position ON private_places(parent_id, position);
    CREATE INDEX idx_private_places_block ON private_places(block_id);
  `)
}

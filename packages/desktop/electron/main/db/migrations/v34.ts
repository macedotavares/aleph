// V34: a tag field hidden on one block (P3,
// docs/plans/p3-tag-changes-without-a-row-per-block.md). × on a tag's field
// in one block takes it off that block, and the file records it as the
// block's `:HIDDEN:` line. The tag's other blocks keep the field. Built from
// the file at every load, like every other table the file holds.

import type { Database } from 'better-sqlite3'

export function v34(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS block_hidden_fields (
      block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
      property_id TEXT NOT NULL REFERENCES property_definitions(id) ON DELETE CASCADE,
      created_at  INTEGER NOT NULL,
      PRIMARY KEY (block_id, property_id)
    );
  `)
}

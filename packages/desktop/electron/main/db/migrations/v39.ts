// The Template rows you took out of a node (docs/plans/template-rows-you-delete.md):
// a node keeps each row of a tag's Template whose copy you deleted or moved
// out of it, written as `:TEMPLATE_DELETED:` in its drawer, and the
// broadcast leaves those rows out, so a full load gives it none of them
// again. `source_id` is the row in the tag's Template; its index finds the
// nodes that name a row whose text changed, for the writer.

import type { Database } from 'better-sqlite3'

export function v39(db: Database): void {
  db.exec(`
    CREATE TABLE block_template_declines (
      block_id   TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
      source_id  TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (block_id, source_id)
    );
    CREATE INDEX idx_template_declines_source ON block_template_declines(source_id);
  `)
}

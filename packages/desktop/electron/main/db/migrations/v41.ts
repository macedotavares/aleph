// V41: a list's view (V1, docs/plans/views.md): how a parent or a search
// node shows the rows under it, sorted, grouped and filtered, kept in the
// file as the block's `:SORT:`, `:GROUP:` and `:FILTER:`. Built from the
// file at every load, like every other table the file holds. A field it
// names goes with its definition.

import type { Database } from 'better-sqlite3'

export function v41(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS block_views (
      block_id          TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE,
      sort_by           TEXT,
      sort_property_id  TEXT REFERENCES property_definitions(id) ON DELETE SET NULL,
      sort_desc         INTEGER NOT NULL DEFAULT 0,
      group_property_id TEXT REFERENCES property_definitions(id) ON DELETE SET NULL,
      hide_done         INTEGER NOT NULL DEFAULT 0,
      updated_at        INTEGER NOT NULL
    );
  `)
}

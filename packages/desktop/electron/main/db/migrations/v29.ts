// V29: a tag's task setting (T9, docs/plans/t9-tag-driven-tasks.md), keyed by
// the tag block's id as `tag_colors` and `tag_extends` are. `mode` is 'on' or
// 'off' ('off' is a child overruling a parent); the field and its Done and
// Not done options are block ids. A trashed tag keeps its row, for undo.
// Rebuilt from the file at every load.

import type { Database } from 'better-sqlite3'

export function v29(db: Database): void {
  db.exec(
    'CREATE TABLE IF NOT EXISTS tag_tasks (' +
      'tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE, ' +
      "mode TEXT NOT NULL CHECK (mode IN ('on', 'off')), " +
      'field_id TEXT, done_id TEXT, todo_id TEXT);',
  )
}

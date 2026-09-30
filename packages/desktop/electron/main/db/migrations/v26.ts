// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'

export function v26(db: Database): void {
  // V26: a tag's colour (docs/plans/tag-colours.md), keyed by the tag block's
  // id so a rename moves nothing. A trashed tag keeps its row, which is what
  // lets undo bring the colour back; the cascade is a safety net for a hard
  // delete. Rebuilt from the file at every load, like the other org-derived
  // tables.
  db.exec(
    'CREATE TABLE IF NOT EXISTS tag_colors (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE, color TEXT NOT NULL);',
  )
}

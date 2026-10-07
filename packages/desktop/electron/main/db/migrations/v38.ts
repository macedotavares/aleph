// V38: a tag that joins every new trail (docs/plans/trails.md, TR1), its
// `:TRAILS: on` line, keyed by the tag block's id as `tag_colors` is. A row
// means on. Rebuilt from the file at every load, like the other org-derived
// tables.

import type { Database } from 'better-sqlite3'

export function v38(db: Database): void {
  db.exec('CREATE TABLE IF NOT EXISTS tag_trails (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE);')
}

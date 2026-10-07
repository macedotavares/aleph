// V2 of walks.db (TR3, docs/plans/trails.md): the walks kept as trails. A
// walk is read from the log anew each time, so Keep remembers it by what the
// log won't change: its first event, and the node the trail ends at.

import type { Database } from 'better-sqlite3'

export function v02(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kept_walks (
      trail_id TEXT PRIMARY KEY,
      walk_key INTEGER NOT NULL,
      end_block TEXT NOT NULL,
      kept_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_kept_walks_walk ON kept_walks(walk_key);
  `)
}

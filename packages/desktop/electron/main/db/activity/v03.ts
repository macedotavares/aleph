// V3 of walks.db (TR3, docs/plans/trails.md): the walks discarded as
// suggestions. By the walk's first event, as a kept walk is remembered: a
// discarded walk leaves the day's Walks and every Came by it would show.

import type { Database } from 'better-sqlite3'

export function v03(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS discarded_walks (
      walk_key INTEGER PRIMARY KEY,
      discarded_at INTEGER NOT NULL
    );
  `)
}

// V1 of walks.db (TR2, docs/plans/trails.md): the walk log. One row an event:
// when, what kind, the event's node, the page on screen, and the rest as
// JSON, so a new kind of event needs no migration.

import type { Database } from 'better-sqlite3'

export function v01(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS walk_events (
      id INTEGER PRIMARY KEY,
      at INTEGER NOT NULL,
      kind TEXT NOT NULL,
      block TEXT,
      page TEXT,
      detail TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_walk_events_at ON walk_events(at);
  `)
}

// V4 of the activity log (TQ0, docs/plans/trail-queries.md): the walk log
// becomes the activity log. Its events keep their rows under the new name;
// the walks kept as trails and discarded as suggestions go with TR3.

import type { Database } from 'better-sqlite3'

export function v04(db: Database): void {
  db.exec(`
    ALTER TABLE walk_events RENAME TO activity_events;
    DROP INDEX idx_walk_events_at;
    CREATE INDEX idx_activity_events_at ON activity_events(at);
    DROP TABLE kept_walks;
    DROP TABLE discarded_walks;
  `)
}

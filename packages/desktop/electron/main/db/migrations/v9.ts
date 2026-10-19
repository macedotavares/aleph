import type { Database } from 'better-sqlite3'

// The trail tag goes with the trails it marked (TQ0,
// docs/plans/trail-queries.md): no tag joins every new trail.
export function v9(db: Database): void {
  db.exec('DROP TABLE tag_trails')
}

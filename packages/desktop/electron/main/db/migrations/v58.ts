import type { Database } from 'better-sqlite3'

// What a Date field's cell shows of a value (docs/plans/date-display.md):
// `day`, `time` or `both`. Written to the definition's drawer as
// `:DATE_SHOW:`, only when not `both`. The stored value never changes.
export function v58(db: Database): void {
  db.exec("ALTER TABLE property_definitions ADD COLUMN date_show TEXT NOT NULL DEFAULT 'both'")
}

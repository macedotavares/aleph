import type { Database } from 'better-sqlite3'

// The part-of field (docs/plans/part-of-and-inverse.md): a holder of the
// definition's field is part of its value. Written to the definition's
// drawer as `:PART_OF: t`.
export function v8(db: Database): void {
  db.exec('ALTER TABLE property_definitions ADD COLUMN part_of INTEGER NOT NULL DEFAULT 0')
}

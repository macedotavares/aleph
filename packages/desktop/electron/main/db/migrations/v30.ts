import type { Database } from 'better-sqlite3'

// A field filled from the row above (docs/plans/field-from-parent.md): an
// empty value takes the parent's when the two meet. Written to the
// definition's drawer as `:FROM_PARENT: t`, only when on.
export function v30(db: Database): void {
  db.exec('ALTER TABLE property_definitions ADD COLUMN from_parent INTEGER NOT NULL DEFAULT 0')
}

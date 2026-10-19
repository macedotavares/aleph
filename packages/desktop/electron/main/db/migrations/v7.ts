import type { Database } from 'better-sqlite3'

// Inverse relations (docs/plans/part-of-and-inverse.md): the name the nodes
// a definition's values point at list its holders under, in a section under
// their Properties. Written to the definition's drawer as `:INVERSE: name`.
export function v7(db: Database): void {
  db.exec('ALTER TABLE property_definitions ADD COLUMN inverse_name TEXT')
}

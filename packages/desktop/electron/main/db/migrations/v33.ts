import type { Database } from 'better-sqlite3'

// Where a node was made (docs/plans/where-made.md): the place node it was
// made in, `:MADE_AT:`; and a place's coordinates, `:GEO: lat,lon`, its
// radius in meters, `:RADIUS:`, and whether notes made inside it record
// nothing, `:QUIET: t` (a named place you keep out).
export function v33(db: Database): void {
  db.exec('ALTER TABLE blocks ADD COLUMN made_at TEXT')
  db.exec('ALTER TABLE blocks ADD COLUMN geo TEXT')
  db.exec('ALTER TABLE blocks ADD COLUMN radius INTEGER')
  // 1 for a quiet place, else null: a column every block shares stays empty.
  db.exec('ALTER TABLE blocks ADD COLUMN place_quiet INTEGER')
}

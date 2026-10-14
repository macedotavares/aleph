import type { Database } from 'better-sqlite3'

// What a list's rows show (`:SHOW:`, docs/plans/views.md, 2026-10-14): the
// fields each row shows at its end, as a JSON list of definition ids, NULL
// for the default (the sort's field); and whether a search node's results
// show their paths.
export function v2(db: Database): void {
  db.exec('ALTER TABLE block_views ADD COLUMN show_fields TEXT')
  db.exec('ALTER TABLE block_views ADD COLUMN show_path INTEGER NOT NULL DEFAULT 0')
}

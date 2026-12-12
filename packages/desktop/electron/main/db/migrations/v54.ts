import type { Database } from 'better-sqlite3'

// How a list lays its rows out (docs/plans/document-view.md): `document`,
// and later `tabs` and `cards`; null for the outline. Written to the list's
// drawer as `:LAYOUT:`.
export function v54(db: Database): void {
  db.exec('ALTER TABLE block_views ADD COLUMN layout TEXT')
}

import type { Database } from 'better-sqlite3'

// A link's card is remembered per view, as an image's figure is (your answer
// of 2026-11-17, docs/plans/web-link-pill.md): the row's `:LINK_PREVIEW: off`
// and the column v35 kept it in are gone.
export function v36(db: Database): void {
  db.exec('ALTER TABLE blocks DROP COLUMN preview_off')
}

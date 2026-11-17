import type { Database } from 'better-sqlite3'

// A row whose link shows no card (your answer of 2026-11-17): its drawer's
// `:LINK_PREVIEW: off`; 1 then, else null.
export function v35(db: Database): void {
  db.exec('ALTER TABLE blocks ADD COLUMN preview_off INTEGER')
}

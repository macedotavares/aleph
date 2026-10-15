import type { Database } from 'better-sqlite3'

// A clipping's place in its PDF (MD2, docs/plans/media-figures.md): the
// `:NOTER_PAGE:` value as written, org-noter's location, on a quote block
// (`kind = 'quote'`). NULL on a quote made by hand and on every other block.
export function v3(db: Database): void {
  db.exec('ALTER TABLE blocks ADD COLUMN clip_place TEXT')
}

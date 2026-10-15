import type { Database } from 'better-sqlite3'

// The PDF a clipping came from (MD2b, docs/plans/media-figures.md): the
// `:NOTER_DOCUMENT:` value as written, the path the row's link holds, on
// the clipping itself so it keeps its PDF wherever it is moved; kept on any
// block that carries the key (an org-noter root heading). NULL otherwise.
export function v4(db: Database): void {
  db.exec('ALTER TABLE blocks ADD COLUMN clip_document TEXT')
}

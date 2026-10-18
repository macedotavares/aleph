import type { Database } from 'better-sqlite3'

// The tag every new clipping from a PDF takes (Settings › PDFs, TASKS.md
// 2026-10-18): the tag block's id, written to its drawer as
// `:CLIPPINGS: on`, as `tag_trails` holds the trails' tag.
export function v5(db: Database): void {
  db.exec('CREATE TABLE tag_clippings (tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE)')
}

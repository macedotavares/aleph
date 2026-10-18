import type { Database } from 'better-sqlite3'

// A tag's default tag for children (TASKS.md, Properties & tags,
// 2026-10-18): the tag a row made under a block carrying `tag_id` takes,
// `child_id` the child tag's block. Written to the tag's drawer as
// `:CHILDREN: name`.
export function v6(db: Database): void {
  db.exec(
    'CREATE TABLE tag_children (' +
      'tag_id TEXT PRIMARY KEY REFERENCES blocks(id) ON DELETE CASCADE, ' +
      'child_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE)',
  )
}

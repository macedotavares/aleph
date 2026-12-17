import type { Database } from 'better-sqlite3'

// A node's look (docs/plans/page-icons-and-covers.md): its icon, the emoji
// drawn before its name, and its cover, the path of the picture across its
// page's top (`assets/NAME`). Each null when unset; written to the node's
// drawer as `:ICON:` and `:COVER:`.
export function v55(db: Database): void {
  db.exec('ALTER TABLE blocks ADD COLUMN icon TEXT')
  db.exec('ALTER TABLE blocks ADD COLUMN cover TEXT')
}

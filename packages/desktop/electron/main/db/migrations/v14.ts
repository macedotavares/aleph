// The links table by kind (EA5, docs/plans/ea5-statements-that-read-what-they-need.md):
// the lists that ask for every link of one kind, the file nodes at every
// refresh and the files in use, read it by this index where they read it whole.

import type { Database } from 'better-sqlite3'

export function v14(db: Database): void {
  db.exec('CREATE INDEX idx_block_links_kind ON block_links(kind, sole, source_kind)')
}

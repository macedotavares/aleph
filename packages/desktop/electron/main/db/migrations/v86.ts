// The Trash's entries from a node someone else shared that the person never placed, while an index built again from the
// files waits for the node's rows (backlog #2287, docs/plans/trashed-shared-row.md): no file holds such an entry, and the
// row it stood under lands later, from the node's document. Each entry's rows as the index held them, as JSON
// (`services/theirs-trash.ts`).
//
// Nothing is copied into it: an index that holds its entries has none waiting.

import type { Database } from 'better-sqlite3'

export function v86(db: Database): void {
  db.exec('CREATE TABLE shared_trash_waiting (node_id TEXT NOT NULL, root_id TEXT NOT NULL, entry TEXT NOT NULL, PRIMARY KEY (node_id, root_id)) WITHOUT ROWID')
}

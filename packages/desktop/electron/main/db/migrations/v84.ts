// The labels that wait for a rename to end (#2427, docs/plans/other-names.md): each block whose labels wait, the text
// they wait from, and whose rows their settle relabels (`all`, a typing of the person's own; `own`, another member's
// typing that reached this computer through a shared node's document, with the text the projection last wrote). Kept in
// the index, in the transaction of the write that sets it, so a wait outlives a crash and every reader of the labels
// sees it from an open's first read (`services/labels.ts`).
//
// Nothing is copied into it: a wait lived in memory alone before.

import type { Database } from 'better-sqlite3'

export function v84(db: Database): void {
  db.exec(`
    CREATE TABLE labels_waiting (
      id TEXT PRIMARY KEY,
      from_text TEXT NOT NULL,
      scope TEXT NOT NULL CHECK (scope IN ('all', 'own')),
      up_to TEXT
    ) WITHOUT ROWID;
  `)
}

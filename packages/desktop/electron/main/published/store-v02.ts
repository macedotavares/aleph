// V2 of published.db (docs/plans/takedown.md): the nodes the instance's operator
// took down, with what was written to the person, and, on each receipt, the
// node it went down with. Both are read again from the instance.

import type { Database } from 'better-sqlite3'

export function v02(db: Database): void {
  db.exec(`
    ALTER TABLE receipts ADD COLUMN taken_down TEXT;
    CREATE TABLE takedowns (
      domain TEXT NOT NULL, author TEXT NOT NULL, node TEXT NOT NULL,
      taken_down_at TEXT NOT NULL, reason TEXT NOT NULL,
      PRIMARY KEY (domain, author, node)
    ) STRICT, WITHOUT ROWID;
  `)
}

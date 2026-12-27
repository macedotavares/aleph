// V1 of published.db (the N4 plan's §4.3). `receipts` is what the instance holds
// of the person, `members` which blocks went public with which node, `roots`
// each published node's last known state, and `journal` a call that is running
// or was cut short. The first three are rebuilt from the instance and the notes.

import type { Database } from 'better-sqlite3'

export function v01(db: Database): void {
  db.exec(`
    CREATE TABLE receipts (
      domain TEXT NOT NULL, author TEXT NOT NULL, id TEXT NOT NULL,
      fingerprint TEXT NOT NULL, published_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      device TEXT NOT NULL,
      withheld INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (domain, author, id)
    ) STRICT, WITHOUT ROWID;
    CREATE TABLE members (root TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (root, id)) STRICT, WITHOUT ROWID;
    CREATE INDEX members_by_id ON members (id);
    CREATE TABLE roots (
      root TEXT PRIMARY KEY, domain TEXT NOT NULL, author TEXT NOT NULL, title TEXT NOT NULL,
      state TEXT NOT NULL, published_at TEXT, checked_at INTEGER
    ) STRICT;
    CREATE TABLE journal (
      seq INTEGER PRIMARY KEY, root TEXT NOT NULL, domain TEXT NOT NULL, author TEXT NOT NULL,
      kind TEXT NOT NULL, ids TEXT NOT NULL, started_at INTEGER NOT NULL
    ) STRICT;
  `)
}

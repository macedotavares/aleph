// V1 of remote.db (the N5 plan's §4.3), a cache that the network rebuilds.
// `blocks` holds each block read from an instance, whole, or the check's verdict
// alone for one that is not shown. `nodes` holds the nodes a reference names,
// and `members` which blocks each of them keeps, so a block two nodes reach is
// stored once and goes with the last of them. `authors` and `removals` hold what
// vouches for a block's signer, and `totals` the bytes kept for each author.

import type { Database } from 'better-sqlite3'

export function v01(db: Database): void {
  db.exec(`
    CREATE TABLE blocks (
      author TEXT NOT NULL, id TEXT NOT NULL,
      signed TEXT, size INTEGER NOT NULL, fingerprint TEXT,
      read_at INTEGER NOT NULL, state TEXT NOT NULL,
      PRIMARY KEY (author, id)
    ) STRICT;
    CREATE TABLE nodes (
      author TEXT NOT NULL, id TEXT NOT NULL, domain TEXT NOT NULL,
      state TEXT NOT NULL, read_at INTEGER, since TEXT, tree_read_at INTEGER,
      looked_at INTEGER NOT NULL,
      blocks INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (author, id)
    ) STRICT, WITHOUT ROWID;
    CREATE INDEX nodes_by_look ON nodes (looked_at) WHERE bytes > 0;
    CREATE INDEX nodes_of_author_by_look ON nodes (author, looked_at) WHERE bytes > 0;
    CREATE TABLE members (
      author TEXT NOT NULL, node TEXT NOT NULL, block TEXT NOT NULL,
      PRIMARY KEY (author, node, block)
    ) STRICT, WITHOUT ROWID;
    CREATE INDEX members_by_block ON members (author, block);
    CREATE TABLE authors (
      author TEXT PRIMARY KEY, domain TEXT NOT NULL, handle TEXT, name TEXT,
      claim TEXT, card TEXT, release TEXT, moved_to TEXT, read_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE removals (
      person TEXT NOT NULL, device TEXT NOT NULL, removal TEXT, read_at INTEGER NOT NULL,
      PRIMARY KEY (person, device)
    ) STRICT, WITHOUT ROWID;
    CREATE TABLE totals (author TEXT PRIMARY KEY, bytes INTEGER NOT NULL) STRICT, WITHOUT ROWID;
  `)
}

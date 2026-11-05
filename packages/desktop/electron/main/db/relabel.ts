// Writes that only carry a tag's name onto the rows that show it (EA13,
// docs/plans/ea13-devices-in-sync.md, question 9): its carriers, its
// bindings and its template copies. The document keeps a tag by its id, so
// its triggers (`document/triggers.ts`) record nothing these write, and a
// tag's rename is one change between devices however many rows carry it.
// A mention's label is the document's to derive from the rows as they read
// (`document/reader.ts`), so a node's rename is recorded as written.
//
// The mark is a row in a temporary table of the connection, there while the
// relabel runs.

import type { Database } from 'better-sqlite3'

const TABLE = 'temp.relabelling'

/** The mark's table, on a connection that may never relabel: the document's triggers read it. */
export function ensureRelabelMark(db: Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS ${TABLE} (at INTEGER PRIMARY KEY)`)
}

/** Runs `fn`, whose writes only carry a name onto the rows that show it. */
export function asRelabel<T>(db: Database, fn: () => T): T {
  ensureRelabelMark(db)
  const marked = db.prepare(`INSERT OR IGNORE INTO ${TABLE} (at) VALUES (1)`).run().changes > 0
  try {
    return fn()
  } finally {
    if (marked) db.prepare(`DELETE FROM ${TABLE}`).run()
  }
}

/** The condition a trigger reads: no relabel is running. */
export const NOT_RELABELLING = `NOT EXISTS (SELECT 1 FROM ${TABLE})`

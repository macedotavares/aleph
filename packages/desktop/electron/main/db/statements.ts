// One prepared statement per SQL text, per connection.
//
// Preparing a statement costs time and native memory, and that memory goes
// back only when the statement is collected, which waits for the process to
// yield to its event loop. A load runs synchronously for seconds, and the
// Library's filing pass asks its questions once per block: preparing them at
// every call held about 5 KB a statement until the load ended, eight
// statements a block, 3.3 GB at 100,000 blocks (2026-10-05). An Extends
// change, a tag deleted, a subtree trashed or restored did the same, each in
// one call. Code that runs per block prepares through here.
//
// A shared statement is safe for `get`, `all` and `run`. An iterator holds
// its statement until it ends, so code that iterates prepares its own.
//
// The cache keeps the most recently used statements, up to a limit: some
// SQL is built with a placeholder list as long as its input, and each
// length is a text of its own.

import type { Database, Statement } from 'better-sqlite3'
import { present } from '@aleph/shared'

/** Statements kept per connection; the least recently used goes first. */
const LIMIT = 500

const cache = new WeakMap<Database, Map<string, Statement>>()

/**
 * The statement for `sql` on `db`, prepared the first time it is asked for.
 * `pluck` and `raw` each give a separate statement: they change the
 * statement itself.
 */
export function statement(db: Database, sql: string, opts: { pluck?: boolean; raw?: boolean } = {}): Statement {
  let byText = cache.get(db)
  if (byText === undefined) {
    byText = new Map()
    cache.set(db, byText)
  }
  const key = opts.pluck === true ? `pluck:${sql}` : opts.raw === true ? `raw:${sql}` : sql
  let stmt = byText.get(key)
  if (stmt !== undefined) {
    // Most recent last: a Map keeps insertion order.
    byText.delete(key)
    byText.set(key, stmt)
    return stmt
  }
  stmt = db.prepare(sql)
  if (opts.pluck === true) stmt.pluck()
  else if (opts.raw === true) stmt.raw()
  byText.set(key, stmt)
  if (byText.size > LIMIT) byText.delete(present(byText.keys().next().value))
  return stmt
}

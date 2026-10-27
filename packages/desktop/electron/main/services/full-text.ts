// Rows added to `blocks` in bulk, indexed in bulk.
//
// The full-text indexes (`blocks_fts`, V8, Cmd+F's `search_fts`, V31, the
// notes' `notes_fts`, V45, and S5's one, `search_words`, v18) follow
// `blocks` through triggers, one index entry per row written. FTS5
// pays about 25 µs for each, against well under one for a row added by an
// `INSERT … SELECT`: copying a Template row onto 7,000 blocks cost more in
// indexing than in copying (docs/plans/p3-tag-changes-without-a-row-per-block.md).

import type { Database } from 'better-sqlite3'
import { SEARCH_COLUMNS_SQL } from '../db/search-words.js'
import { statement } from '../db/statements.js'

/**
 * Run `insert`, which adds rows to `blocks` and changes none, with the
 * indexes' triggers at rest (`search_fts_paused`, V31, V35 and V45), then
 * index the rows it added in one statement per index. Call it inside a
 * transaction, so a failure takes the pause back with the rows. When the
 * triggers rest already, as through a load, which rebuilds the indexes
 * after, it only runs `insert`.
 */
export function insertBlocksIndexedInBulk<T>(db: Database, insert: () => T): T {
  if (statement(db, 'SELECT 1 FROM search_fts_paused').get() !== undefined) return insert()
  const from = statement(db, 'SELECT COALESCE(MAX(rowid), 0) FROM blocks', { pluck: true }).get() as number
  statement(db, 'INSERT INTO search_fts_paused (id) VALUES (1)').run()
  let out: T
  try {
    out = insert()
  } finally {
    statement(db, 'DELETE FROM search_fts_paused').run()
  }
  statement(db, 'INSERT INTO blocks_fts (rowid, content) SELECT rowid, content FROM blocks WHERE rowid > ?').run(from)
  statement(
    db,
    'INSERT INTO search_fts (rowid, content, note) SELECT rowid, content, note FROM blocks WHERE rowid > ?',
  ).run(from)
  statement(db, 'INSERT INTO notes_fts (rowid, note) SELECT rowid, note FROM blocks WHERE rowid > ?').run(from)
  statement(db, `INSERT INTO search_words (rowid, text, names, note) SELECT ${SEARCH_COLUMNS_SQL} FROM blocks b WHERE b.rowid > ?`).run(from)
  return out
}

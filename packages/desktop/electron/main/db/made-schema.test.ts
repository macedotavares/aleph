// An empty index made from what this process's first was left with (`migrations/made-schema.ts`) is the one the
// migrations make: every table, index, view and trigger in the same order, every row, and the same words and triggers
// working in it. A migration that leaves something the copy misses fails here.

import { describe, expect, it } from 'vitest'
import Sqlite, { type Database } from 'better-sqlite3'
import { INDEX_VERSION, openMemoryDatabase, runMigrations } from './index.js'
import { quoteIdent } from './sql.js'

/** What `db` holds, whole: each object as SQLite keeps it, and each table's rows, a virtual table's own among them. */
function whole(db: Database): unknown {
  const objects = db.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY rowid').all() as Array<{ type: string; name: string }>
  const rows = objects
    .filter((o) => o.type === 'table')
    .map((o) => [
      o.name,
      db
        .prepare(`SELECT * FROM ${quoteIdent(o.name)}`)
        .raw()
        .all(),
    ])
  return { version: db.pragma('user_version', { simple: true }), objects, rows }
}

const empty = (): Database => {
  const db = new Sqlite(':memory:')
  runMigrations(db)
  return db
}

describe('an empty index made after the first', () => {
  it('holds what the migrations leave, and is checked whole', () => {
    // The first in this file, so the migrations made it; the second takes what it was left with.
    const first = empty()
    const second = empty()
    expect(whole(second)).toEqual(whole(first))
    expect(second.pragma('user_version', { simple: true })).toBe(INDEX_VERSION)
    expect(second.pragma('integrity_check', { simple: true })).toBe('ok')
    expect((whole(first) as { rows: unknown[][] }).rows.length).toBeGreaterThan(20)
  })

  it('shares nothing with another made beside it', () => {
    const [one, other] = [openMemoryDatabase(), openMemoryDatabase()]
    const before = whole(other)
    one.prepare("UPDATE blocks SET content = 'Ferry' WHERE id = (SELECT id FROM blocks LIMIT 1)").run()
    expect(one.prepare("SELECT COUNT(*) FROM blocks WHERE content = 'Ferry'").pluck().get()).toBe(1)
    expect(whole(other)).toEqual(before)
  })
})

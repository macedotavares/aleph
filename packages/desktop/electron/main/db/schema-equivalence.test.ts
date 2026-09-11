// A2 acceptance test: is a fresh database built by the TypeScript migration
// runner schema-identical to one built by the Rust?
//
// The Rust oracle dumps `sqlite_master` after running its own `init_db`. This
// builds a fresh database through `openDatabase` and compares every table,
// index, trigger and view — by name and by DDL.
//
// Fixtures come from packages/org/scripts/run-oracle.sh and are gitignored, so
// this suite skips cleanly without them.

import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDatabase } from './index.js'

const FIXTURE = resolve(
  import.meta.dirname,
  '../../../../org/fixtures/oracle/ACME.org/schema.json',
)

interface SchemaObject {
  type: string
  name: string
  tbl_name: string
  sql: string | null
}

/**
 * SQLite records the CREATE statement verbatim, including the whitespace of
 * whichever source produced it. Only the DDL's meaning is being compared, so
 * collapse runs of whitespace and drop the trailing semicolon.
 */
function normalizeSql(sql: string | null): string | null {
  if (sql === null) return null
  return sql.replace(/\s+/g, ' ').replace(/;\s*$/, '').trim()
}

function dumpSchema(dbPath: string): SchemaObject[] {
  const db = openDatabase(dbPath)
  try {
    return db
      .prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name')
      .all() as SchemaObject[]
  } finally {
    db.close()
  }
}

describe.skipIf(!existsSync(FIXTURE))('fresh schema matches the Rust', () => {
  it('every table, index and trigger agrees by name and DDL', () => {
    const expected = JSON.parse(readFileSync(FIXTURE, 'utf8')) as SchemaObject[]

    const dir = mkdtempSync(join(tmpdir(), 'aleph-schema-'))
    let actual: SchemaObject[]
    try {
      actual = dumpSchema(dir)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    // Internal auto-indexes and FTS shadow tables are created by SQLite
    // itself, so they follow from the DDL rather than being part of it.
    const isOurs = (o: SchemaObject): boolean =>
      !o.name.startsWith('sqlite_') && !/^blocks_fts_(data|idx|content|docsize|config)$/.test(o.name)

    const mine = actual.filter(isOurs)
    const theirs = expected.filter(isOurs)

    // Guard against the filter emptying both sides and passing vacuously.
    expect(theirs.length).toBeGreaterThan(20)
    expect(mine.map(o => `${o.type}:${o.name}`).sort()).toEqual(
      theirs.map(o => `${o.type}:${o.name}`).sort(),
    )

    const byName = new Map(theirs.map(o => [`${o.type}:${o.name}`, o]))
    for (const o of mine) {
      const other = byName.get(`${o.type}:${o.name}`)!
      expect(normalizeSql(o.sql), `DDL for ${o.type} ${o.name}`).toBe(normalizeSql(other.sql))
    }
  })

  it('reports the same schema version as the Rust constant', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-version-'))
    try {
      const db = openDatabase(dir)
      const row = db.prepare('SELECT version FROM schema_version').get() as { version: number }
      db.close()
      expect(row.version).toBe(16)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('seeds exactly six anchors, five of them placed under Root', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-seed-'))
    try {
      const db = openDatabase(dir)
      const blocks = db
        .prepare("SELECT id, content FROM blocks WHERE id LIKE '00000000-0000-0000-0000-00000000000%' ORDER BY id")
        .all() as Array<{ id: string; content: string }>
      const placements = db
        .prepare('SELECT block_id, position FROM placements WHERE parent_id = ? ORDER BY position')
        .all('00000000-0000-0000-0000-000000000001') as Array<{ block_id: string; position: string }>
      db.close()

      expect(blocks.map(b => b.content)).toEqual([
        'Root',
        'Library',
        'Calendar',
        'Tags',
        'Properties',
        'Favorites',
      ])
      expect(placements.map(p => p.position)).toEqual(['a0', 'a1', 'a2', 'a3', 'a4'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('running migrations twice is a no-op', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-idem-'))
    try {
      const first = dumpSchema(dir)
      const second = dumpSchema(dir)
      expect(second).toEqual(first)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

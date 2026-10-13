// The index's schema: the baseline, made in an empty index, and no other
// version opened (docs/plans/no-legacy-paths.md).

import { describe, expect, it } from 'vitest'
import Sqlite from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { INDEX_VERSION, IndexVersionMismatch, openDatabase } from './index.js'

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-index-'))
  try {
    return fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('the index schema', () => {
  it("is made whole in an empty index, at this build's version, with the anchors", () => {
    withDir((dir) => {
      const db = openDatabase(dir)
      expect(db.pragma('user_version', { simple: true })).toBe(INDEX_VERSION)
      expect(db.prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'blocks'").pluck().get()).toBe(1)
      expect(db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBeGreaterThan(0)
      db.close()
      // Opened again, it is left as it is.
      const again = openDatabase(dir)
      expect(again.pragma('user_version', { simple: true })).toBe(INDEX_VERSION)
      again.close()
    })
  })

  it('refuses an index from before the baseline, or from a newer build', () => {
    withDir((dir) => {
      const old = new Sqlite(join(dir, 'index.db'))
      old.exec('CREATE TABLE schema_version (version INTEGER)')
      old.close()
      expect(() => openDatabase(dir)).toThrow(IndexVersionMismatch)
    })
    withDir((dir) => {
      const newer = new Sqlite(join(dir, 'index.db'))
      newer.pragma(`user_version = ${INDEX_VERSION + 1}`)
      newer.exec('CREATE TABLE t (x)')
      newer.close()
      expect(() => openDatabase(dir)).toThrow(IndexVersionMismatch)
    })
  })
})

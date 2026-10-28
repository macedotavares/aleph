// What the index records about the org file (P1,
// docs/plans/p1-index-outlives-launch.md).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { renderWorkspace } from './org-sync/sync.js'
import { hashText, markIndexDirty, readOrgFileState, recordOrgFile, unwrittenBlocks } from './org-file-state.js'
import { getOrCreateDate } from './services/blocks.js'
import { trashBlock } from './services/trash.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const h = (lvl: number, title: string, id: string) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PARENT = 'ab000000-0000-4000-a000-000000000001'
const CHILD = 'ab000000-0000-4000-a000-000000000002'
const LINKED = 'ab000000-0000-4000-a000-000000000003'
const ORG =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Parent', PARENT) +
  h(4, 'Child', CHILD) +
  h(3, `See [[id:${LINKED}][a value block]]`, 'ab000000-0000-4000-a000-000000000004')

function withDb<T>(fn: (db: Database) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-org-file-state-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, ORG)
      return fn(db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const record = (db: Database) => {
  const { text, written } = renderWorkspace(db)
  recordOrgFile(db, text, written, 'b', 1000)
  return text
}

describe('the record of the org file', () => {
  it('holds the hash and size of what was written, and a clean index', () => {
    withDb(db => {
      const text = record(db)
      expect(readOrgFileState(db)).toEqual({
        sha256: hashText(text),
        size: Buffer.byteLength(text),
        writtenAt: 1000,
        dirty: false,
        loadVersion: 'b',
      })
    })
  })

  it('is marked when the index changes, and clean again at the next write', () => {
    withDb(db => {
      record(db)
      markIndexDirty(db)
      expect(readOrgFileState(db)?.dirty).toBe(true)
      record(db)
      expect(readOrgFileState(db)?.dirty).toBe(false)
    })
  })

  it('lists what the write left out: a trashed block and what hung under it, an empty day', () => {
    withDb(db => {
      const ctx = { db, requestOrgSync: () => {} }
      trashBlock(ctx, PARENT)
      const day = getOrCreateDate(ctx, 2026, 9, 12)
      record(db)
      expect(unwrittenBlocks(db).sort()).toEqual([CHILD, PARENT, day.dayId, day.monthId, day.yearId].sort())
    })
  })

  it('leaves out a stub the file only links to', () => {
    withDb(db => {
      record(db)
      expect(db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get(LINKED)).toBe(1)
      expect(unwrittenBlocks(db)).toEqual([])
    })
  })
})

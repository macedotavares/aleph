// What the index records about the folder's org files (P1,
// docs/plans/p1-index-outlives-launch.md; by file since EA12a).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { renderFolder } from './org-sync/sync.js'
import {
  blobId,
  folderHash,
  leftOut,
  markIndexDirty,
  readOrgFileRecords,
  readOrgFileState,
  recordAhead,
  recordedBlobNotHeldBack,
  recordOrgFiles,
  unwrittenBlocks,
} from './org-file-state.js'
import { getOrCreateDate } from './services/calendar-dates.js'
import { trashBlock } from './services/trash.js'
import { present } from '@aleph/shared'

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

/** The index's files recorded as written, each a size and a time of its own. */
const record = (db: Database) => {
  const { files, written } = renderFolder(db)
  const wrote = new Map([...files].map(([path, text], i) => [path, { blob: blobId(text), size: Buffer.byteLength(text), mtimeMs: i }]))
  recordOrgFiles(db, wrote, [], { all: leftOut(db, written) }, 'b', 1000)
  return files
}

describe('the record of the org files', () => {
  it('holds each file’s blob, size and time, the folder’s hash, and a clean index', () => {
    withDb(db => {
      const files = record(db)
      const records = readOrgFileRecords(db)
      expect([...records.keys()].sort()).toEqual([...files.keys()].sort())
      for (const [path, text] of files) expect(present(records.get(path)).blob).toBe(blobId(text))
      expect(readOrgFileState(db)).toEqual({
        sha256: folderHash(records),
        size: [...files.values()].reduce((n, text) => n + Buffer.byteLength(text), 0),
        writtenAt: 1000,
        dirty: false,
        loadVersion: 'b',
      })
    })
  })

  it('gives the blob a file is recorded with, and none for one held back or not recorded (#167)', () => {
    withDb(db => {
      const files = record(db)
      expect(recordedBlobNotHeldBack(db, 'home.org')).toBe(blobId(present(files.get('home.org'))))
      recordAhead(db, ['home.org'], { asked: [], left: [] })
      expect(recordedBlobNotHeldBack(db, 'home.org')).toBeNull()
      expect(recordedBlobNotHeldBack(db, 'library/2026-10.org')).toBeNull()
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

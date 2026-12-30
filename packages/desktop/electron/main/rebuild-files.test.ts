// What a rebuild of the index reads, and what it goes without (macedotavares/aleph-backlog#1420,
// docs/plans/files-kept-online-only.md): a file whose bytes a sync service keeps online only, with the size and time
// its record has, is read from Aleph's own copy, once the copy's hash is the record's, so nothing is downloaded and it
// works offline. One that is new or changed is waited for in the jobs process (`openWhenHere`) and refuses the rebuild
// elsewhere, with the index it was to replace whole. The kept open's missing copy is left for the next open, and the
// trash is waited for only where no index holds one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite, { type Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { loadWorkspace } from './org-sync/load.js'
import { writeFolderText } from './org-sync/test-support.js'
import { DB_FILENAME } from './db/index.js'
import { markIndexDirty, readOrgFileRecords, recordIndexZone } from './org-file-state.js'
import { openWorkspaceIndex, type OpenOptions } from './open-workspace.js'
import type { Ctx } from './services/context.js'
import { trashBlock } from './services/trash.js'
import { openWhenHere } from './when-here.js'
import { trashRecord } from './workspace-trash.js'
import { lastWrittenDir } from './workspace-folder.js'
import { download, evict, placeholderOf } from '../../test-support/icloud-placeholders.js'
import { downloadReads, evictBytes, forgetDataless, isMadeDataless, makeDataless, materialize, wholeTimes } from '../../test-support/dataless-files.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from './platform.js'

vi.mock('node:fs', async (original) => (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
// No test can reach a sync service: a case brings an evicted file back itself.
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const PAGE = 'b6000000-0000-4000-a000-000000000006'
const ROW = 'b7000000-0000-4000-a000-000000000007'
const drawer = (id: string, day = '2026-09-29 Tue') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [${day} 09:00]\n:END:\n`
/** A note on Home, and a Library page made in October with a row: two files, `home.org` and `library/2026-10.org`. */
const ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping\n${drawer(NOTE)}` +
  `** Library\n${drawer(LIBRARY_BLOCK_ID)}*** A page of October\n${drawer(PAGE, '2026-10-05 Mon')}**** Buy oat milk\n${drawer(ROW, '2026-10-05 Mon')}`

let root: string
let dir: string
let folder: string
let home: string
let month: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-rebuild-files-'))
  dir = join(root, 'index')
  folder = join(root, 'workspace')
  home = join(folder, 'home.org')
  month = join(folder, 'library', '2026-10.org')
  writeFolderText(folder, ORG)
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const options = (extra: Partial<OpenOptions> = {}): OpenOptions => ({
  load: (db, content, trash) => {
    loadWorkspace(db, content, { trash })
  },
  loadVersion: 'load:1',
  zone: hostTimeZone(),
  ...extra,
})

const open = (extra: Partial<OpenOptions> = {}) => openWorkspaceIndex(dir, folder, options(extra))

/** The open, which must serve. */
function served(extra: Partial<OpenOptions> = {}): Extract<ReturnType<typeof open>, { ok: true }> {
  const opened = open(extra)
  if (!opened.ok) throw opened.error
  return opened
}

/** The folder opened once and closed, each file at a time a test can keep. `last` runs on the index before it closes. */
function openedOnce(last: (db: Database) => void = () => {}): void {
  const { db } = served()
  last(db)
  wholeTimes(db, folder)
  db.close()
}

const contentOf = (db: Database, id: string) => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
/** A service context whose writes mark the index, as the session's does. */
const marking = (db: Database): Ctx => ({
  db,
  requestOrgSync: () => {
    markIndexDirty(db)
  },
})
const copyOf = (path: string) => join(lastWrittenDir(dir), path)

describe('a rebuild with files whose bytes are online only (#1420)', () => {
  it('reads Aleph’s copy of each file as recorded, and downloads none', () => {
    openedOnce()
    evictBytes(home)
    evictBytes(month)
    const { db, path, unread } = served({ rebuild: true })
    expect(path).toBe('rebuilt')
    expect(contentOf(db, NOTE)).toBe('A note worth keeping')
    expect(contentOf(db, ROW)).toBe('Buy oat milk')
    expect(unread).toEqual(new Map())
    db.close()
    // Both stay online only: neither read, nor asked for, nor written over.
    for (const file of [home, month]) {
      expect(downloadReads(file)).toBe(0)
      expect(isMadeDataless(file)).toBe(true)
    }
    expect(downloadByReading).not.toHaveBeenCalled()
    // The next open finds every file as recorded.
    const again = served()
    expect(again.path).toBe('kept')
    again.db.close()
  })

  it('reads a file that is here from the folder, beside one that is away', () => {
    openedOnce()
    evictBytes(home)
    writeFileSync(month, readFileSync(month, 'utf8').replace('Buy oat milk', 'Buy oat milk and bread'))
    const { db } = served({ rebuild: true })
    expect(contentOf(db, NOTE)).toBe('A note worth keeping')
    expect(contentOf(db, ROW)).toBe('Buy oat milk and bread')
    db.close()
    expect(downloadReads(home)).toBe(0)
  })

  it('uses no copy whose hash is not the record’s: it refuses with the file’s code, asks for it, and leaves the index whole', () => {
    openedOnce()
    evictBytes(month)
    writeFileSync(copyOf('library/2026-10.org'), readFileSync(copyOf('library/2026-10.org'), 'utf8').replace('Buy oat milk', 'A torn copy'))
    expect(open({ rebuild: true })).toMatchObject({ ok: false, error: { code: 'ONLINE_ONLY', key: 'library/2026-10.org' } })
    expect(downloadReads(month)).toBe(0)
    expect(downloadByReading).toHaveBeenCalledExactlyOnceWith(month)
    const kept = served()
    expect(kept.path).toBe('kept')
    expect(contentOf(kept.db, ROW)).toBe('Buy oat milk')
    kept.db.close()
  })

  it('refuses a changed file on this process, downloads nothing, and reads it once it is down', () => {
    openedOnce()
    makeDataless(month, readFileSync(month, 'utf8').replace('Buy oat milk', 'Buy rye bread'))
    expect(open({ rebuild: true })).toMatchObject({ ok: false, error: { code: 'ONLINE_ONLY', key: 'library/2026-10.org' } })
    expect(downloadReads(month)).toBe(0)
    expect(isMadeDataless(month)).toBe(true)
    materialize(month)
    const { db } = served({ rebuild: true })
    expect(contentOf(db, ROW)).toBe('Buy rye bread')
    db.close()
  })

  it('refuses a file no index recorded, as every file is on a new computer', () => {
    makeDataless(month)
    expect(open()).toMatchObject({ ok: false, error: { code: 'ONLINE_ONLY', key: 'library/2026-10.org' } })
    expect(downloadReads(month)).toBe(0)
  })

  it('reads the copies an index at another version recorded, and keeps that index until the rebuild lands', () => {
    openedOnce((db) => {
      db.prepare('INSERT INTO graph_node_positions (node_id, x, y, updated_at) VALUES (?, 10, 20, 0)').run(NOTE)
    })
    const { db } = served()
    db.pragma('user_version = 9999')
    db.close()
    evictBytes(home)
    makeDataless(month)
    // Refused while the month is away: what only the old index holds is not lost.
    expect(open().ok).toBe(false)
    expect(existsSync(join(dir, DB_FILENAME))).toBe(true)
    materialize(month)
    const after = served()
    expect(after.path).toBe('rebuilt')
    expect(contentOf(after.db, NOTE)).toBe('A note worth keeping')
    expect(after.db.prepare('SELECT x, y FROM graph_node_positions WHERE node_id = ?').get(NOTE)).toEqual({ x: 10, y: 20 })
    after.db.close()
    expect(downloadReads(home)).toBe(0)
  })
})

describe('the open job’s wait for a rebuild’s files (#1420)', () => {
  const asTheJob = (extra: Partial<OpenOptions> = {}) => openWhenHere(folder, (step) => open({ ...extra, ...step }), 1_000)

  it('is over as soon as a changed file is down', async () => {
    openedOnce()
    makeDataless(month, readFileSync(month, 'utf8').replace('Buy oat milk', 'Buy rye bread'))
    vi.mocked(downloadByReading).mockImplementation((...files) => {
      for (const file of files) materialize(file)
    })
    const opened = await asTheJob({ rebuild: true })
    if (!opened.ok) throw opened.error
    expect(contentOf(opened.db, ROW)).toBe('Buy rye bread')
    opened.db.close()
    expect(downloadByReading).toHaveBeenCalledExactlyOnceWith(month)
    expect(downloadReads(month)).toBe(0)
  })

  it('never starts for files as recorded, nor for one under a service nobody can ask', async () => {
    openedOnce()
    evictBytes(home)
    evict(month, 'Nextcloud')
    const start = performance.now()
    const opened = await asTheJob({ rebuild: true })
    if (!opened.ok) throw opened.error
    // Aleph's copy of each: one as recorded, one named unread (#1942).
    expect(contentOf(opened.db, NOTE)).toBe('A note worth keeping')
    expect(contentOf(opened.db, ROW)).toBe('Buy oat milk')
    expect(opened.unread).toEqual(new Map([['library/2026-10.org', 'NEXTCLOUD_ONLY']]))
    opened.db.close()
    rmSync(dir, { recursive: true })
    expect(await asTheJob()).toMatchObject({ ok: false, error: { code: 'NEXTCLOUD_ONLY' } })
    expect(performance.now() - start).toBeLessThan(1_000)
    expect(askCloudForFile).not.toHaveBeenCalled()
  })
})

describe('the kept open’s missing copy (#1420)', () => {
  it('is left while its file is away: the file is asked for, not read, and the next open copies it', async () => {
    openedOnce()
    evictBytes(month)
    rmSync(copyOf('library/2026-10.org'))
    const first = served()
    expect(first.path).toBe('kept')
    first.db.close()
    await Promise.resolve()
    expect(downloadReads(month)).toBe(0)
    expect(downloadByReading).toHaveBeenCalledExactlyOnceWith(month)
    expect(existsSync(copyOf('library/2026-10.org'))).toBe(false)
    materialize(month)
    served().db.close()
    expect(readFileSync(copyOf('library/2026-10.org'), 'utf8')).toContain('Buy oat milk')
  })

  it('takes no edit made to another file by heading, which would write over the one away', () => {
    openedOnce()
    evictBytes(month)
    rmSync(copyOf('library/2026-10.org'))
    writeFileSync(home, readFileSync(home, 'utf8').replace('A note worth keeping', 'Edited in Emacs'))
    const reload = vi.fn(() => ({ ok: true }))
    expect(open({ reload })).toMatchObject({ ok: false, error: { code: 'ONLINE_ONLY' } })
    expect(reload).not.toHaveBeenCalled()
    expect(isMadeDataless(month)).toBe(true)
    materialize(month)
    const { db } = served()
    expect(contentOf(db, NOTE)).toBe('Edited in Emacs')
    db.close()
  })
})

describe('the trash a rebuild loads while it is away (#1420)', () => {
  const trash = () => join(folder, '.aleph', 'trash.org')
  const trashed = (db: Database) => db.prepare('SELECT block_id FROM trash').pluck().all() as string[]
  /** The row in the Trash, and in its file, which the open after the write writes. */
  function withTrashedRow(): void {
    openedOnce((db) => {
      trashBlock(marking(db), ROW)
    })
    openedOnce()
    expect(readFileSync(trash(), 'utf8')).toContain(ROW)
  }

  it('is the old index’s own, and nothing is written over the file', () => {
    withTrashedRow()
    makeDataless(trash())
    const { db } = served({ rebuild: true })
    expect(trashed(db)).toEqual([ROW])
    db.close()
    expect(downloadReads(trash())).toBe(0)
    expect(isMadeDataless(trash())).toBe(true)
  })

  it('refuses with no old index, where an empty trash would load', () => {
    withTrashedRow()
    rmSync(dir, { recursive: true })
    makeDataless(trash())
    expect(open()).toMatchObject({ ok: false, error: { code: 'ONLINE_ONLY', key: '.aleph/trash.org' } })
    expect(downloadReads(trash())).toBe(0)
    expect(isMadeDataless(trash())).toBe(true)
    materialize(trash())
    const { db } = served()
    expect(trashed(db)).toEqual([ROW])
    db.close()
  })

  it('under a service nobody can ask, loads empty, and no open writes an empty trash over the file or beside its placeholder', () => {
    withTrashedRow()
    const kept = readFileSync(trash(), 'utf8')
    rmSync(dir, { recursive: true })
    evict(trash(), 'Nextcloud')
    const first = served()
    expect(trashed(first.db)).toEqual([])
    first.db.close()
    served().db.close()
    expect(existsSync(trash())).toBe(false)
    expect(existsSync(placeholderOf(trash(), 'Nextcloud'))).toBe(true)
    download(trash())
    expect(readFileSync(trash(), 'utf8')).toBe(kept)
    const { db } = served()
    expect(trashed(db)).toEqual([ROW])
    db.close()
    expect(readFileSync(trash(), 'utf8')).toContain(ROW)
  })
})

describe('an index of another zone, away from the files (#1420)', () => {
  it('is rebuilt offline from Aleph’s copies', () => {
    openedOnce((db) => {
      recordIndexZone(db, 'Asia/Tokyo')
    })
    evictBytes(home)
    evictBytes(month)
    const { db, path } = served({ zone: 'Europe/Lisbon' })
    expect(path).toBe('rebuilt')
    expect(contentOf(db, ROW)).toBe('Buy oat milk')
    db.close()
    expect(downloadReads(home) + downloadReads(month)).toBe(0)
  })
})

/** An open of a computer that doesn't write the files, another one doing so. */
const HOLDS: Partial<OpenOptions> = { named: { file: () => false, trash: () => false, copy: () => false, leave: true } }

describe('a rebuild after a rebuild, with a file still away (#2116)', () => {
  for (const [who, opts] of [
    ['a computer that writes the files', {}],
    ['a computer that doesn’t write them', HOLDS],
  ] as const) {
    it(`${who} keeps its copy and its record of a month under a placeholder, and rebuilds from it again`, () => {
      openedOnce()
      const text = readFileSync(month, 'utf8')
      const { db: before } = served(opts)
      const recorded = readOrgFileRecords(before)
      before.close()
      expect(recorded.has('library/2026-10.org')).toBe(true)
      evict(month, 'Nextcloud')
      for (const time of ['first', 'second']) {
        const { db, path } = served({ rebuild: true, ...opts })
        expect([time, path, contentOf(db, ROW)]).toEqual([time, 'rebuilt', 'Buy oat milk'])
        expect(readOrgFileRecords(db)).toEqual(recorded)
        expect(readFileSync(copyOf('library/2026-10.org'), 'utf8')).toBe(text)
        db.close()
      }
      download(month)
      const { db, path } = served(opts)
      expect(path).toBe('kept')
      expect(contentOf(db, ROW)).toBe('Buy oat milk')
      db.close()
    })

    it(`${who} keeps the trash’s record while its file is away: back as it was, it stands, and an entry emptied elsewhere stays gone`, () => {
      openedOnce((db) => {
        trashBlock(marking(db), ROW)
      })
      openedOnce()
      const trash = join(folder, '.aleph', 'trash.org')
      const { db: before } = served(opts)
      const recorded = trashRecord(before)
      before.close()
      expect(recorded).not.toBeNull()
      makeDataless(trash)
      const first = served({ rebuild: true, ...opts })
      expect(trashRecord(first.db)).toEqual(recorded)
      first.db.close()
      materialize(trash)
      const back = served(opts)
      expect(back.path).toBe('kept')
      back.db.close()
      // Another computer has emptied the Trash since.
      writeFileSync(trash, '')
      const { db } = served()
      expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([])
      db.close()
    })
  }

  it('a trash loaded as none for want of an index keeps no record, so its file is loaded once it is back', () => {
    openedOnce((db) => {
      trashBlock(marking(db), ROW)
    })
    openedOnce()
    // An index another era made: its records are read, and its rows aren't.
    const old = new Sqlite(join(dir, DB_FILENAME))
    old.pragma('user_version = 1')
    old.close()
    const trash = join(folder, '.aleph', 'trash.org')
    evict(trash, 'Nextcloud')
    const first = served()
    expect(trashRecord(first.db)).toBeNull()
    first.db.close()
    download(trash)
    const { db } = served()
    expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toEqual([ROW])
    db.close()
  })
})

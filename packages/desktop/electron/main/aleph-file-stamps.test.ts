// What an open reads of the folder's hidden `.aleph/` (macedotavares/aleph-backlog#1423,
// docs/plans/files-kept-online-only.md): the index records each file's size and time beside its hash, as it records
// an org file's, so a file as recorded isn't read, here or online only, and one that moved is. Every read of a file
// under `.aleph/` is counted here, whatever calls it. The trash is still read whole by a rebuild, and a rebuild asked
// for reads every file. The month's bundles are held by `history/bundles-known.test.ts`, the zone at launch by
// `launch-zone.test.ts` and the snapshot by `org-sync/snapshot-away.test.ts`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import Sqlite, { type Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { PLACE_GROUPS, hostTimeZone, placeGroup, present } from '@aleph/shared'
import { DB_FILENAME } from './db/index.js'
import { v71 as addFileStamps } from './db/migrations/v71.js'
import { placesFile } from './graph-places.js'
import { recordIndexZone } from './org-file-state.js'
import { loadWorkspace } from './org-sync/load.js'
import { writeFolderText } from './org-sync/test-support.js'
import { openWorkspaceIndex, type OpenOptions } from './open-workspace.js'
import { COVER_POSITIONS, WIDTHS } from './workspace-files.js'
import { readWorkspaceSettings, settingsFromIndex } from './workspace-settings.js'
import { TRASH_FILE } from './workspace-trash.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { sleep, waitUntil } from '../../test-support/session-waits.js'
import { downloadReads, evictBytes, forgetDataless, isMadeDataless, makeDataless, materialize } from '../../test-support/dataless-files.js'
import { downloadByReading, isOnlineOnly } from './platform.js'

/** Each file read, in order, and what to do as one is: a write between the look and the read, or after it. */
const seen = vi.hoisted(() => ({ files: [] as string[], as: null as ((file: string) => void) | null }))
vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (original) => {
  const fs = (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>())
  const read = fs.readFileSync as (file: unknown, ...rest: unknown[]) => unknown
  return {
    ...fs,
    readFileSync: (file: unknown, ...rest: unknown[]): unknown => {
      if (typeof file === 'string') {
        seen.files.push(file)
        seen.as?.(file)
      }
      return read(file, ...rest)
    },
  }
})
vi.mock('node:fs/promises', async (original) => {
  const promises = (await import('../../test-support/dataless-files.js')).withDatalessPromises(await original<typeof import('node:fs/promises')>())
  const read = promises.readFile as (file: unknown, ...rest: unknown[]) => unknown
  return {
    ...promises,
    readFile: (file: unknown, ...rest: unknown[]): unknown => {
      if (typeof file === 'string') seen.files.push(file)
      return read(file, ...rest)
    },
  }
})
// No test can reach a sync service: a case brings a file back itself.
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const NOTE = 'ac000000-0000-4000-a000-000000000001'
const GONE = 'ac000000-0000-4000-a000-000000000002'
const drawer = (id: string, more = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n${more}:END:\n`
const ORG = `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A made-up note\n${drawer(NOTE)}`
const TRASH = `* A row thrown away\n${drawer(GONE, ':TRASHED: [2026-10-06 Tue 09:00]\n')}`
const PICTURE = 'assets/kite.png'
const widths = (px: number) => WIDTHS.render([{ block_id: NOTE, path: PICTURE, width: px, updated_at: 0 }])
const covers = (y: number) => COVER_POSITIONS.render([{ block_id: NOTE, path: PICTURE, y, updated_at: 0 }])
const NOTES_GROUP = placeGroup(NOTE)

let root: string
let dir: string
let folder: string
let dbs: Database[]
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-file-stamps-'))
  dir = join(root, 'index')
  folder = join(root, 'workspace')
  dbs = []
  mkdirSync(folder)
  writeFolderText(folder, ORG)
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  seen.files = []
})

afterEach(() => {
  session?.close()
  session = null
  for (const db of dbs) db.close()
  seen.as = null
  forgetDataless()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const at = (name: string) => join(folder, '.aleph', name)
/** `text` as the file `name`, at a time of whole seconds, `second` of a made-up hour: one a test can give back. */
function put(name: string, text: string, second = 0): void {
  mkdirSync(dirname(at(name)), { recursive: true })
  writeFileSync(at(name), text)
  touch(name, second)
}
function touch(name: string, second: number): void {
  const time = new Date(Date.UTC(2026, 9, 7, 9, 0, second))
  utimesSync(at(name), time, time)
}
/** Every file an open looks at, as another computer left them: 68. */
function putAll(): string[] {
  put('settings.json', `{\n  "name": "Kites",\n  "timeZone": "${hostTimeZone()}"\n}\n`)
  put(WIDTHS.name, widths(320))
  put(COVER_POSITIONS.name, covers(40))
  put(TRASH_FILE, TRASH)
  const groups = Array.from({ length: PLACE_GROUPS }, (_, g) => placesFile(g))
  for (const [g, name] of groups.entries()) put(name, g === NOTES_GROUP ? `{\n  "${NOTE}": [10, 20]\n}\n` : '{}\n')
  return ['settings.json', WIDTHS.name, COVER_POSITIONS.name, TRASH_FILE, ...groups]
}
/** The same, opened once and each at a whole second again, which a file evicted as it is keeps: the index's record of them so too. */
function putAsRecorded(): string[] {
  const all = putAll()
  opened()
  for (const name of all) touch(name, 10)
  opened()
  return all
}
/** The files under `.aleph/` that `run` reads, but a device's own facts and the document's, by name. */
function readsOf(run: () => void): string[] {
  seen.files = []
  run()
  return alephReads()
}
const alephReads = () =>
  seen.files
    .filter((file) => file.startsWith(at('') + sep))
    .map((file) =>
      file
        .slice(at('').length + 1)
        .split(sep)
        .join('/'),
    )
    .filter((name) => !name.startsWith('devices/') && !name.startsWith('document/'))
    .sort()

const options = (extra: Partial<OpenOptions> = {}): OpenOptions => ({
  load: (db, content, trash) => {
    loadWorkspace(db, content, { trash })
  },
  loadVersion: 'load:1',
  zone: hostTimeZone(),
  ...extra,
})
/** The folder opened, `check` run on its index, and closed: how the open went. */
function opened(extra: Partial<OpenOptions> = {}, check: (db: Database) => void = () => {}): string {
  const result = openWorkspaceIndex(dir, folder, options(extra))
  if (!result.ok) throw result.error
  try {
    check(result.db)
  } finally {
    result.db.close()
  }
  return result.path
}
const widthIn = (db: Database) => db.prepare('SELECT width FROM asset_widths WHERE block_id = ?').pluck().get(NOTE)
/** What the index records of `name`, but its hash. */
const recordOfFile = (db: Database, name: string) =>
  db.prepare('SELECT size, mtime_ms, written_at FROM aleph_file_state WHERE name = ?').get(name) as
    | { size: number | null; mtime_ms: number | null; written_at: number }
    | undefined

describe('an open reads only the files of `.aleph/` that moved off their record', () => {
  it('reads each of the 68 at the first open, and none at the second', () => {
    const all = putAll()
    expect(all).toHaveLength(68)
    // A first open builds the index and then writes, so it looks at the trash twice.
    expect([...new Set(readsOf(() => opened()))]).toEqual([...all].sort())
    let how = ''
    expect(
      readsOf(() => {
        how = opened({}, (db) => {
          expect(widthIn(db)).toBe(320)
          expect(settingsFromIndex(db).name).toBe('Kites')
          expect(db.prepare('SELECT count(*) FROM trash').pluck().get()).toBe(1)
        })
      }),
    ).toEqual([])
    expect(how).toBe('kept')
  })

  it('reads one whose time moved once, though it says the same, and keeps the time it was recorded', () => {
    putAll()
    opened()
    let before: ReturnType<typeof recordOfFile>
    opened({}, (db) => {
      before = recordOfFile(db, WIDTHS.name)
    })
    for (const name of [WIDTHS.name, TRASH_FILE, placesFile(3)]) touch(name, 30)
    expect(readsOf(() => opened())).toEqual([placesFile(3), WIDTHS.name, TRASH_FILE].sort())
    expect(
      readsOf(() =>
        opened({}, (db) => {
          expect(recordOfFile(db, WIDTHS.name)).toEqual({ ...present(before), mtime_ms: statSync(at(WIDTHS.name)).mtimeMs })
        }),
      ),
    ).toEqual([])
  })

  it('reads one changed at the same size, and one changed at the same time with another size', () => {
    putAll()
    opened()
    put(WIDTHS.name, widths(480), 1)
    put(COVER_POSITIONS.name, covers(7), 0)
    expect(
      readsOf(() =>
        opened({}, (db) => {
          expect(widthIn(db)).toBe(480)
          expect(db.prepare('SELECT y FROM cover_positions').pluck().get()).toBe(7)
        }),
      ),
    ).toEqual([COVER_POSITIONS.name, WIDTHS.name].sort())
    expect(readsOf(() => opened())).toEqual([])
  })

  it('takes a changed group of the Graph’s places, and reads no other', () => {
    putAll()
    opened()
    put(placesFile(NOTES_GROUP), `{\n  "${NOTE}": [30, 40]\n}\n`, 1)
    expect(readsOf(() => opened())).toEqual([placesFile(NOTES_GROUP)])
  })

  it('keeps no size and time for a file that changed while it was read: the next open reads it', () => {
    putAll()
    opened()
    put(WIDTHS.name, widths(480), 1)
    // Another computer's write lands between the look and the read's end.
    seen.as = (file) => {
      if (file !== at(WIDTHS.name)) return
      seen.as = null
      const old = readFileSync(file, 'utf8')
      expect(old).toBe(widths(480))
      put(WIDTHS.name, widths(9), 2)
    }
    opened({}, (db) => {
      expect(widthIn(db)).toBe(9)
      expect(recordOfFile(db, WIDTHS.name)).toMatchObject({ size: null, mtime_ms: null })
    })
    expect(readsOf(() => opened())).toEqual([WIDTHS.name])
    expect(readsOf(() => opened())).toEqual([])
  })

  it('writes the file when the index moved ahead of it, and the next open reads none', () => {
    putAll()
    opened({}, (db) => {
      db.prepare('UPDATE asset_widths SET width = 55').run()
    })
    opened()
    expect(readFileSync(at(WIDTHS.name), 'utf8')).toBe(widths(55))
    expect(readsOf(() => opened())).toEqual([])
  })

  it('takes the settings another computer wrote and named, once', () => {
    putAll()
    const named = { file: () => false, trash: () => false, copy: (name: string) => name === 'settings.json', leave: true }
    opened()
    put('settings.json', '{\n  "name": "Kites and strings"\n}\n', 5)
    // Its rows come by that computer's log, so the open records the file as read, and no more.
    expect(readsOf(() => opened({ named }))).toEqual(['settings.json'])
    expect(readsOf(() => opened({ named }))).toEqual([])
  })

  it('takes settings another computer left with no name for them, on the computer that writes', () => {
    putAll()
    opened()
    put('settings.json', '{\n  "name": "Kites and strings"\n}\n', 5)
    expect(
      readsOf(() =>
        opened({}, (db) => {
          expect(settingsFromIndex(db).name).toBe('Kites and strings')
        }),
      ),
    ).toEqual(['settings.json'])
    expect(readsOf(() => opened())).toEqual([])
  })
})

describe('the files of `.aleph/` kept online only', () => {
  it('are neither read nor asked for while they are as recorded, and nobody asks the system about them', () => {
    const all = putAsRecorded()
    for (const name of all) evictBytes(at(name))
    vi.mocked(isOnlineOnly).mockClear()
    expect(
      readsOf(() =>
        opened({}, (db) => {
          expect(widthIn(db)).toBe(320)
        }),
      ),
    ).toEqual([])
    expect(isOnlineOnly).not.toHaveBeenCalled()
    expect(downloadByReading).not.toHaveBeenCalled()
    expect(all.every((name) => isMadeDataless(at(name)))).toBe(true)
  })

  it('are asked for where they changed, the index’s copy standing until one is down', async () => {
    putAll()
    opened()
    makeDataless(at(WIDTHS.name), widths(480))
    expect(
      readsOf(() =>
        opened({}, (db) => {
          expect(widthIn(db)).toBe(320)
        }),
      ),
    ).toEqual([])
    await Promise.resolve()
    expect(vi.mocked(downloadByReading).mock.calls.flat()).toEqual([at(WIDTHS.name)])
    expect(downloadReads(at(WIDTHS.name))).toBe(0)
    materialize(at(WIDTHS.name))
    opened({}, (db) => {
      expect(widthIn(db)).toBe(480)
    })
  })

  it('are never written over, though as recorded, when the index moved ahead: asked for, and written once back', async () => {
    putAsRecorded()
    opened({}, (db) => {
      db.prepare('UPDATE asset_widths SET width = 55').run()
    })
    evictBytes(at(WIDTHS.name))
    opened()
    await Promise.resolve()
    expect(isMadeDataless(at(WIDTHS.name))).toBe(true)
    expect(vi.mocked(downloadByReading).mock.calls.flat()).toEqual([at(WIDTHS.name)])
    materialize(at(WIDTHS.name))
    opened()
    expect(readFileSync(at(WIDTHS.name), 'utf8')).toBe(widths(55))
  })
})

describe('an index from before sizes and times were recorded', () => {
  it('opens as it is, reads each file once, and records what it read', () => {
    const all = putAll()
    opened()
    // The index as the build before left it, and the migration an open runs on it.
    const old = new Sqlite(join(dir, DB_FILENAME))
    old.exec('ALTER TABLE aleph_file_state DROP COLUMN size; ALTER TABLE aleph_file_state DROP COLUMN mtime_ms')
    const before = old.prepare('SELECT name, sha256, written_at FROM aleph_file_state ORDER BY name').all() as object[]
    old.transaction(() => {
      addFileStamps(old)
    })()
    expect(before).toHaveLength(68)
    expect(old.prepare('SELECT * FROM aleph_file_state ORDER BY name').all()).toEqual(before.map((row) => ({ ...row, size: null, mtime_ms: null })))
    old.close()
    let how = ''
    expect(
      readsOf(() => {
        how = opened()
      }),
    ).toEqual([...all].sort())
    expect(how).toBe('kept')
    expect(readsOf(() => opened())).toEqual([])
  })
})

describe('a rebuild', () => {
  it('reads the trash whole and the copies as recorded not at all, and the open after it reads none', () => {
    putAll()
    // The index read the files' times in another zone, so the open builds it again.
    opened({}, (db) => {
      recordIndexZone(db, hostTimeZone() === 'Asia/Tokyo' ? 'Europe/Lisbon' : 'Asia/Tokyo')
    })
    let how = ''
    expect(
      new Set(
        readsOf(() => {
          how = opened({}, (db) => {
            expect(widthIn(db)).toBe(320)
            expect(settingsFromIndex(db).name).toBe('Kites')
            expect(db.prepare('SELECT count(*) FROM trash').pluck().get()).toBe(1)
          })
        }),
      ),
    ).toEqual(new Set([TRASH_FILE]))
    expect(how).toBe('rebuilt')
    expect(readsOf(() => opened())).toEqual([])
  })

  it('asked for reads every file, so one a restore gave other text under its size and time is taken then', () => {
    const all = putAsRecorded()
    // The same size, and the time given back: nothing tells it from the file recorded.
    put(WIDTHS.name, widths(480), 10)
    expect(
      readsOf(() =>
        opened({}, (db) => {
          expect(widthIn(db)).toBe(320)
        }),
      ),
    ).toEqual([])
    expect(
      new Set(
        readsOf(() =>
          opened({ rebuild: true }, (db) => {
            expect(widthIn(db)).toBe(480)
          }),
        ),
      ),
    ).toEqual(new Set(all))
    expect(readsOf(() => opened())).toEqual([])
  })
})

describe('a session', () => {
  async function run(): Promise<WorkspaceSession> {
    const s = createWorkspaceSession(join(root, 'app'), 'build-1')
    s.open({ path: join(folder, 'home.org'), dir: folder, status: 'ready' })
    session = s
    await waitUntil(() => s.getCtx() !== null)
    return s
  }

  it('reads no file of `.aleph/` as recorded: none at its open, none for the window’s check, none for the snapshot', { timeout: 40_000 }, async () => {
    putAll()
    const first = await run()
    // The copies are written a second after the open; the trash, and the phone's snapshot with its searches run, at the quit.
    present(first.getCtx()).requestOrgSync()
    await sleep(2500)
    await first.quit(5000)
    session = null
    expect(existsSync(at('snapshot.json'))).toBe(true)
    seen.files = []
    const second = await run()
    expect(readWorkspaceSettings(folder).name).toBe('Kites')
    await sleep(2500)
    expect(alephReads()).toEqual([])
    second.close()
    session = null
  })
})

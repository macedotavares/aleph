// The reload's rebuild (test audit MD15, `session/reload.ts`'s `rebuild`): when the reload by heading refuses the
// files changed outside Aleph, the session builds the index again from every file. A file that drops an anchor's heading
// is one it refuses; the cases make the refusal by a mock of the reload (`refuse.reload`), since the files a loader reads
// back whole are rarely refused. Three cases hold what the rebuild does: from the files alone, merged
// with an edit Aleph holds unsaved, and the old index reopened when the files will not load. A fourth holds a version
// Aleph wrote that comes back with a row deleted since (#2019, docs/plans/returning-files.md): the rebuild brings it back.
// A fifth holds an edit made outside Aleph on an older version (#1855): the rebuild keeps the rows Aleph added since.
//
// The harness is live-reload.test.ts's: a session over a temp folder, an edit made to a file, a wait for the windows to
// hear of it.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, present, type WorkspaceReload } from '@aleph/shared'
import { splitWrittenMark } from '@aleph/org'
import { openDatabase } from './db/index.js'
import { BucketStore, DOCUMENT_DB } from './document/store.js'
import { blobId } from './org-file-state.js'
import { serializeWorkspace } from './org-sync/sync.js'
import { readFolderText, writeFolderText } from './org-sync/test-support.js'
import { rebuildHere, type RebuildBehind, type RebuildJob } from './rebuild-behind.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import { getOrCreateDate } from './services/calendar-dates.js'
import { positionAfterLast } from './services/positions.js'
import { trashBlock } from './services/trash.js'
import { deleteForGood } from './services/trash-view.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { GIT, sleep, waitUntil, watchArmed } from '../../test-support/session-waits.js'
import { savedFromOlder } from '../../test-support/older-edit.js'
import { downloadReads, evictBytes, forgetDataless, isMadeDataless, makeDataless, materialize, wholeTimes } from '../../test-support/dataless-files.js'
import { LastWritten, lastWrittenDir } from './workspace-folder.js'
import { downloadByReading, isOnlineOnly } from './platform.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (original) => (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
// No test can reach a sync service (#1420): a case brings a file whose bytes are online only back itself.
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  isOnlineOnly: vi.fn(() => false),
  downloadByReading: vi.fn(),
}))

/** The rebuild's load, refused for the cases that hold the old index reopened. */
const refuse = vi.hoisted(() => ({ on: false, asked: 0, reload: false }))
vi.mock('./org-sync/reload-files.js', async (original) => {
  const real = await original<typeof import('./org-sync/reload-files.js')>()
  return {
    ...real,
    reloadByFiles: (...args: Parameters<typeof real.reloadByFiles>) => {
      if (refuse.reload) return { ok: false as const, reason: 'refused for the test' }
      return real.reloadByFiles(...args)
    },
  }
})
vi.mock('./open-workspace.js', async (original) => {
  const real = await original<typeof import('./open-workspace.js')>()
  return {
    ...real,
    openWorkspaceIndex: (...args: Parameters<typeof real.openWorkspaceIndex>) => {
      if (refuse.on && args[2].rebuild === true) {
        refuse.asked++
        return { ok: false as const, error: new Error('refused for the test') }
      }
      return real.openWorkspaceIndex(...args)
    },
  }
})

const HOME = '00000000-0000-0000-0000-000000000008'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(OTHER)}`

let root: string
let folder: string
let org: string
let session: WorkspaceSession | null = null
let heard: WorkspaceReload[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-reload-rebuild-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  org = join(folder, 'home.org')
  heard = []
  refuse.on = false
  refuse.asked = 0
  refuse.reload = true
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
})

afterEach(() => {
  session?.close()
  session = null
  forgetDataless()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

async function started(git: string | null = null): Promise<WorkspaceSession> {
  const s = createWorkspaceSession(
    join(root, 'app'),
    'build-1',
    undefined,
    (r) => {
      heard.push(r)
    },
    undefined,
    git,
  )
  s.open({ path: org, dir: folder, status: 'ready' })
  session = s
  // The watch starts: macOS can drop an event that close to it.
  await watchArmed(folder)
  return s
}

const until = (check: () => boolean, ms = 6000) => waitUntil(check, ms, 25)

const ctxOf = (s: WorkspaceSession) => {
  const ctx = s.getCtx()
  if (ctx === null) throw new Error('the session holds no index')
  return ctx
}
const contentsOf = (s: WorkspaceSession) => ctxOf(s).db.prepare('SELECT content FROM blocks').pluck().all() as string[]
const contentOf = (s: WorkspaceSession, id: string) => ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined

/** Saved: home.org holds what `check` asks of it and Aleph's mark, and the save's one second has passed. */
async function saved(check: (text: string) => boolean): Promise<string> {
  const marked = (text: string) => splitWrittenMark(text).mark === blobId(splitWrittenMark(text).body)
  await until(() => check(readFileSync(org, 'utf8')) && marked(readFileSync(org, 'utf8')))
  await sleep(1500)
  return readFileSync(org, 'utf8')
}

/** An edit made in another editor: a row typed at the end of home.org, which the mocked reload refuses. */
function dropHomeOutside(): void {
  writeFileSync(org, `${readFileSync(org, 'utf8')}* A row typed in another editor\n`)
}

describe('a reload by heading that refuses the files builds the index again', () => {
  it('from every file, and the windows hear a reload that names everything', async () => {
    const log = vi.spyOn(console, 'error')
    const s = await started()
    dropHomeOutside()
    await until(() => heard.length > 0)
    expect(heard).toHaveLength(1)
    expect(log.mock.calls.some((call) => String(call[0]).startsWith('[org] the reload by heading refused the files'))).toBe(true)
    // Built again from the files: the new row is in.
    expect(contentsOf(s)).toContain('A row typed in another editor')
    // The index writes the files it was built from.
    expect(serializeWorkspace(ctxOf(s).db)).toBe(readFolderText(folder))
  })

  it('merged with an edit Aleph holds unsaved, which stays', async () => {
    const s = await started()
    updateBlock(ctxOf(s), OTHER, 'Typed in Aleph', null)
    dropHomeOutside()
    await until(() => heard.length > 0)
    expect(contentsOf(s)).toContain('A row typed in another editor')
    // The edit made in Aleph is merged into what the files hold.
    expect(contentOf(s, OTHER)).toBe('Typed in Aleph')
    expect(readFileSync(org, 'utf8')).toContain('Typed in Aleph')
  })

  it('leaves the old index in place when the files will not load, and keeps working on it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = await started()
    refuse.on = true
    dropHomeOutside()
    await until(() => refuse.asked > 0)
    await sleep(500)
    // Nothing was reloaded: the windows heard no reload, and the index holds what it held.
    expect(heard).toHaveLength(0)
    expect(contentOf(s, NOTE)).toBe('A note worth keeping')
    // An edit made in Aleph still lands, in the index the session reopened.
    refuse.on = false
    updateBlock(ctxOf(s), NOTE, 'Typed after the refusal', null)
    expect(contentOf(s, NOTE)).toBe('Typed after the refusal')
  })

  it('a returning file whose reload by heading is refused brings its rows back through the rebuild and keeps the edits', async () => {
    const log = vi.spyOn(console, 'error')
    const s = await started()
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph first', null)
    const before = await saved((text) => text.includes('Typed in Aleph first'))
    trashBlock(ctxOf(s), OTHER)
    deleteForGood(ctxOf(s), [OTHER])
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph since', null)
    await saved((text) => text.includes('Typed in Aleph since') && !text.includes('Another note'))
    heard = []

    // The version Aleph wrote before the delete comes back.
    writeFileSync(org, before)
    await until(() => heard.length > 0)
    expect(log.mock.calls.some((call) => String(call[0]).startsWith('[org] the reload by heading refused the files'))).toBe(true)
    expect(contentOf(s, OTHER)).toBe('Another note')
    expect(contentOf(s, NOTE)).toBe('Typed in Aleph since')
    await until(() => readFileSync(org, 'utf8').includes('Another note') && readFileSync(org, 'utf8').includes('Typed in Aleph since'))
  }, 30_000)

  // An edit made outside Aleph on an older version (#1855, docs/plans/outside-edit-merge.md): the rebuild merges it
  // with that version from History as its base, so the row Aleph added since stays.
  it('a file edited outside Aleph on an older version, whose reload by heading is refused, keeps the rows Aleph added since', async () => {
    const log = vi.spyOn(console, 'error')
    const s = await started(GIT)
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph first', null)
    const older = await saved((text) => text.includes('Typed in Aleph first'))
    present(ctxOf(s).cutVersion)()
    await present(ctxOf(s).history).settled()
    createBlock(ctxOf(s), 'Bread from the corner shop', null, HOME, positionAfterLast(ctxOf(s).db, HOME))
    await saved((text) => text.includes('Bread from the corner shop'))
    heard = []

    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace('* Another note\n', '* Another note, retyped in an editor\n')),
    )
    await until(() => heard.length > 0)
    expect(log.mock.calls.some((call) => String(call[0]).startsWith('[org] the reload by heading refused the files'))).toBe(true)
    expect(contentOf(s, OTHER)).toBe('Another note, retyped in an editor')
    expect(contentsOf(s)).toContain('Bread from the corner shop')
    expect(heard[0]).toMatchObject({ conflicts: 0, baseMissing: false })
    await until(() => readFileSync(org, 'utf8').includes('Bread from the corner shop') && readFileSync(org, 'utf8').includes('retyped in an editor'))
    expect(serializeWorkspace(ctxOf(s).db)).toBe(readFolderText(folder))
  }, 30_000)
})

describe('a row a take brought without its place, after a crash and a reload that builds the index again (#2121)', () => {
  const ROW = 'Buy oat milk'
  const indexDir = () => workspaceIndexDir(join(root, 'app'), folder)
  /** Each computer's own file in the folder, with its text. */
  const deviceFiles = () => {
    const devices = join(folder, '.aleph', 'devices')
    return readdirSync(devices, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.json'))
      .map((name): [string, string] => [join(devices, name), readFileSync(join(devices, name), 'utf8')])
  }
  const parentsOf = (s: WorkspaceSession, id: string) => ctxOf(s).db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(id) as string[]

  /**
   * A session that opens on a row with no place, named in the store as waiting for it: the one before took it from a
   * log and crashed before its upkeep, still holding the role in its file (a quit gives the role up).
   */
  async function startedWithWaitingRow(): Promise<{ s: WorkspaceSession; id: string }> {
    const before = await started()
    const id = createBlock(ctxOf(before), ROW, null, null, 'a0').block.id
    await sleep(1000)
    const held = deviceFiles()
    before.close()
    for (const [path, text] of held) writeFileSync(path, text)
    const store = new BucketStore(join(indexDir(), DOCUMENT_DB), 5n)
    store.setMeta('unplaced', JSON.stringify([id]))
    store.close()
    return { s: await started(), id }
  }

  it('is filed in the Library at the launch, and stays beside the edit made outside Aleph', async () => {
    const { s, id } = await startedWithWaitingRow()
    dropHomeOutside()
    await until(() => heard.length > 0)
    expect(contentsOf(s)).toContain('A row typed in another editor')
    expect([contentOf(s, id), parentsOf(s, id)]).toEqual([ROW, [LIBRARY_BLOCK_ID]])
    await until(() => readFolderText(folder).includes(ROW))
    expect(readFolderText(folder)).toContain('A row typed in another editor')
  }, 30_000)
})

describe('a reload’s rebuild with a file kept online only (#1420)', () => {
  const PAGE = 'aa000000-0000-4000-a000-000000000003'
  const MONTH = 'library/2026-10.org'
  const month = () => join(folder, MONTH)
  const WITH_MONTH = `${ORG}** Library\n${drawer('00000000-0000-0000-0000-000000000002')}*** A page of October\n${drawer(PAGE)}`
  const indexDir = () => workspaceIndexDir(join(root, 'app'), folder)

  /** The workspace with a Library page in October, its files at times a test can keep, and a session on it. */
  async function startedWithMonth(evicted: boolean): Promise<WorkspaceSession> {
    writeFolderText(folder, WITH_MONTH)
    const first = createWorkspaceSession(join(root, 'app'), 'build-1')
    first.open({ path: org, dir: folder, status: 'ready' })
    first.close()
    const db = openDatabase(indexDir())
    wholeTimes(db, folder)
    db.close()
    if (evicted) evictBytes(month())
    return started()
  }

  it('reads Aleph’s copy of a file as recorded, and downloads nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = await startedWithMonth(true)
    dropHomeOutside()
    await until(() => heard.length > 0)
    expect(contentsOf(s)).toContain('A row typed in another editor')
    expect(contentOf(s, PAGE)).toBe('A page of October')
    expect(downloadReads(month())).toBe(0)
    expect(isMadeDataless(month())).toBe(true)
  })

  it('after a quit that merged an edit with one made outside Aleph, takes Aleph’s copy of a month that went online only since (#2116)', async () => {
    const s = await startedWithMonth(false)
    updateBlock(ctxOf(s), OTHER, 'Typed just before the quit', null)
    dropHomeOutside()
    s.close()
    session = null
    // The quit wrote the merge, and the month has nothing new to say.
    expect(readFileSync(org, 'utf8')).toContain('A row typed in another editor')
    expect(readFileSync(org, 'utf8')).toContain('Typed just before the quit')
    evictBytes(month())
    const again = await started()
    expect(contentsOf(again)).toEqual(expect.arrayContaining(['A row typed in another editor', 'Typed just before the quit', 'A page of October']))
    expect(downloadReads(month())).toBe(0)
    expect(isMadeDataless(month())).toBe(true)
  })

  it('is put off while a changed file is away, the index open and the unsaved edit whole, and lands once it is back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const s = await startedWithMonth(false)
    const db = ctxOf(s).db
    makeDataless(month(), readFileSync(month(), 'utf8').replace('A page of October', 'A page renamed elsewhere'))
    updateBlock(ctxOf(s), OTHER, 'Typed in Aleph', null)
    dropHomeOutside()
    await until(() => vi.mocked(downloadByReading).mock.calls.length > 0)
    await sleep(1500)
    // The index was never closed: a write lands in it, and the rebuild was not asked for.
    expect(ctxOf(s).db).toBe(db)
    expect(db.open).toBe(true)
    expect(heard).toHaveLength(0)
    expect(contentOf(s, OTHER)).toBe('Typed in Aleph')
    expect(contentOf(s, PAGE)).toBe('A page of October')
    expect(downloadReads(month())).toBe(0)
    expect(isMadeDataless(month())).toBe(true)
    updateBlock(ctxOf(s), NOTE, 'Typed while it was away', null)
    materialize(month())
    await until(() => heard.length > 0, 15_000)
    expect(contentsOf(s)).toEqual(
      expect.arrayContaining(['A row typed in another editor', 'Typed in Aleph', 'Typed while it was away', 'A page renamed elsewhere']),
    )
    await until(() => readFileSync(org, 'utf8').includes('Typed while it was away'))
    expect(readFileSync(org, 'utf8')).toContain('A row typed in another editor')
  }, 30_000)

  it('is put off for a file as recorded whose copy is gone, which is asked for', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const s = await startedWithMonth(true)
    const copies = new LastWritten(lastWrittenDir(indexDir()))
    copies.write(new Map([[MONTH, null]]))
    dropHomeOutside()
    await until(() => vi.mocked(downloadByReading).mock.calls.some((files) => files.includes(month())))
    expect(contentOf(s, NOTE)).toBe('A note worth keeping')
    expect(downloadReads(month())).toBe(0)
    materialize(month())
    await until(() => heard.length > 0, 15_000)
    expect(contentsOf(s)).toContain('A row typed in another editor')
    expect(contentOf(s, PAGE)).toBe('A page of October')
    expect(existsSync(month())).toBe(true)
  }, 30_000)
})

describe('the save after a swap, whose reload of a new file is refused (#2083)', () => {
  const month = () => join(folder, 'calendar', '2027-03.org')
  const THEIRS = '#+title: 2027-03 March\n* 2027-03-09 Tuesday\n** Water the ferns\n'

  /**
   * A session swapped onto an index whose new load adds the first row of a
   * month, while another app makes that month's file: the save after the
   * swap finds a file no record names, and the reload by heading refuses it.
   */
  async function swappedOntoNewFile(): Promise<WorkspaceSession> {
    refuse.reload = false
    const before = createWorkspaceSession(join(root, 'app'), 'build-1')
    before.open({ path: org, dir: folder, status: 'ready' })
    before.close()
    const db = new Sqlite(join(workspaceIndexDir(join(root, 'app'), folder), 'index.db'))
    db.prepare("UPDATE org_file_state SET build = 'load:0'").run()
    db.close()
    const start = (job: RebuildJob): RebuildBehind => {
      const run = rebuildHere(job)
      return {
        done: run.done.then((result) => {
          const built = openDatabase(job.dir, job.name)
          const ctx = { db: built, requestOrgSync: () => {} }
          const { dayId } = getOrCreateDate(ctx, 2027, 3, 5)
          createBlock(ctx, 'First row of the month', null, dayId, positionAfterLast(built, dayId))
          built.close()
          mkdirSync(join(folder, 'calendar'), { recursive: true })
          writeFileSync(month(), THEIRS)
          refuse.reload = true
          return result
        }),
        stop: run.stop,
      }
    }
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, start)
    session = s
    s.open({ path: org, dir: folder, status: 'ready' })
    const kept = ctxOf(s).db
    await until(() => ctxOf(s).db !== kept)
    return s
  }

  it('builds the index again with both, and the session goes on', async () => {
    const s = await swappedOntoNewFile()
    expect(contentsOf(s)).toEqual(expect.arrayContaining(['First row of the month', 'Water the ferns']))
    expect(readFileSync(month(), 'utf8')).toContain('First row of the month')
    expect(readFileSync(month(), 'utf8')).toContain('Water the ferns')
    updateBlock(ctxOf(s), OTHER, 'Typed after the swap', null)
    await until(() => readFileSync(org, 'utf8').includes('Typed after the swap'))
  })

  it('leaves the file as the other app made it while it will not load, and writes both once it does', async () => {
    refuse.on = true
    const s = await swappedOntoNewFile()
    expect(refuse.asked).toBeGreaterThan(0)
    expect(readFileSync(month(), 'utf8')).toBe(THEIRS)
    expect(contentsOf(s)).toContain('First row of the month')
    refuse.on = false
    refuse.reload = false
    // The next save goes through the reload again.
    updateBlock(ctxOf(s), OTHER, 'Typed after the swap', null)
    await until(() => readFileSync(month(), 'utf8').includes('First row of the month'))
    expect(readFileSync(month(), 'utf8')).toContain('Water the ferns')
    await until(() => readFileSync(org, 'utf8').includes('Typed after the swap'))
    expect(contentsOf(s)).toEqual(expect.arrayContaining(['First row of the month', 'Water the ferns', 'Typed after the swap']))
  })
})

// The index built behind the window waits for the save that holds a pending edit. That save meets a file changed outside
// and can build the index again on the spot, by this version's load: the one built behind then has nothing to stand in
// for, and it was swapped in over it (#2081).
it('the index a reload builds inside the swap’s own save stays, and the one built behind the window goes', async () => {
  createdByAnotherLoad()
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const start = (job: RebuildJob): RebuildBehind => {
    const run = rebuildHere(job)
    return {
      // Both edits land as the build ends, so the swap's own save is the first to meet them.
      done: run.done.then((result) => {
        updateBlock(ctxOf(s), OTHER, 'Typed in Aleph', null)
        dropHomeOutside()
        return result
      }),
      stop: run.stop,
    }
  }
  const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, (r) => heard.push(r), undefined, null, undefined, start)
  session = s
  s.open({ path: org, dir: folder, status: 'ready' })
  await until(() => heard.length > 0)
  const rebuilt = ctxOf(s).db
  await sleep(300)
  expect(ctxOf(s).db).toBe(rebuilt)
  expect(log.mock.calls.filter((call) => String(call[0]).includes('took over'))).toEqual([])
  expect(contentsOf(s)).toContain('A row typed in another editor')
  expect(contentOf(s, OTHER)).toBe('Typed in Aleph')
  expect(existsSync(join(workspaceIndexDir(join(root, 'app'), folder), 'index.db.behind'))).toBe(false)
})

/** A workspace whose index another version of the load built. */
function createdByAnotherLoad(): void {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open({ path: org, dir: folder, status: 'ready' })
  s.close()
  const db = new Sqlite(join(workspaceIndexDir(join(root, 'app'), folder), 'index.db'))
  db.prepare("UPDATE org_file_state SET build = 'load:0'").run()
  db.close()
}

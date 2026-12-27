// An open whose kept index can't serve builds it again in the jobs process, never on the main one
// (macedotavares/aleph-backlog#1420, docs/plans/files-kept-online-only.md): handed over once, just before the rebuild,
// with what the open already put into History, so a file changed outside Aleph is one version, named so. The job waits
// for a file a sync service keeps online only while files go on arriving; with none, the open fails with the file's
// name, and the index and every file stay as they were. A quit or a switch ends the wait.
//
// The kept index is made one that can't serve by the load's version that built it, which this session, with no rebuild
// behind the window, builds again.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, present, type WorkspaceStatus } from '@aleph/shared'
import { createGit } from './history/git.js'
import { HISTORY_REPO } from './history/workspace-history.js'
import { runOpenJob, type OpenJob } from './open-job.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from './platform.js'
import { refusedBy } from './unread-notice.js'
import { writeFolderText } from './org-sync/test-support.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import type { JobResult, WorkspaceJob, WorkspaceJobs } from './workspace-jobs.js'
import { downloadReads, evictBytes, forgetDataless, isMadeDataless, makeDataless, materialize, wholeTimes } from '../../test-support/dataless-files.js'
import { GIT } from '../../test-support/session-waits.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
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
const drawer = (id: string, day = '2026-09-29 Tue') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [${day} 09:00]\n:END:\n`
/** A note on Home, and a Library page made in October: two files. */
const ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping\n${drawer(NOTE)}` +
  `** Library\n${drawer(LIBRARY_BLOCK_ID)}*** A page of October\n${drawer(PAGE, '2026-10-05 Mon')}`
/** The trash file as another computer writes it, with a row it put in the Trash. */
const LET_GO = `* A row let go\n${drawer('bb000000-0000-4000-a000-000000000002').replace(':END:', ':TRASHED: [2026-10-06 Tue 09:00]\n:END:')}`

let root: string
let folder: string
let home: string
let month: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-open-handover-'))
  folder = join(root, 'workspace')
  home = join(folder, 'home.org')
  month = join(folder, 'library', '2026-10.org')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  session?.close()
  session = null
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** How long the job here waits with no file arriving. */
const QUIET = 1_500

/** A host that runs each open in this process, a turn of the event loop later. A job stopped answers so at once, as a killed one, and what it still does is let go. */
function hostHere(planted: Array<(job: OpenJob) => JobResult> = []) {
  const ran: WorkspaceJob[] = []
  let stops = 0
  const host: WorkspaceJobs = {
    run(job, onProgress) {
      ran.push(job)
      let stop = (): void => {}
      const stopped = new Promise<JobResult>((resolve) => {
        stop = () => {
          stops++
          resolve({ ok: false, error: 'stopped' })
        }
      })
      const run = async (): Promise<JobResult> => {
        await new Promise((resolve) => setImmediate(resolve))
        if (job.kind !== 'open') return { ok: false, error: `no ${job.kind} jobs in this test` }
        const plant = planted.shift()
        if (plant !== undefined) return plant(job)
        try {
          return { ok: true, opened: await runOpenJob(job, (p) => onProgress?.(p), QUIET) }
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err), ...refusedBy(err) }
        }
      }
      return { done: Promise.race([run(), stopped]), stop }
    },
    stop() {
      // Nothing outlives a test: each job's answer is waited for.
    },
  }
  return { host, ran, stops: () => stops }
}

const status = (dir = folder): WorkspaceStatus => ({ path: join(dir, 'home.org'), dir, status: 'ready' })

function sessionOn(host: WorkspaceJobs, statuses: WorkspaceStatus[] = [], app = 'app'): WorkspaceSession {
  return createWorkspaceSession(
    join(root, app),
    'build-1',
    undefined,
    undefined,
    undefined,
    GIT,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    host,
    (s) => void statuses.push(s),
  )
}

const reached = async (s: WorkspaceSession, what: WorkspaceStatus['status']) => {
  await vi.waitFor(
    () => {
      expect(s.getStatus().status).toBe(what)
    },
    { timeout: 10_000 },
  )
}

const indexDir = () => workspaceIndexDir(join(root, 'app'), folder)
const contentOf = (s: WorkspaceSession, id: string) =>
  present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined

/** The folder opened and closed, its files at times a test can keep, and its index one another load built: the next open can't serve it. */
async function openedByAnotherLoad(): Promise<void> {
  const s = sessionOn(hostHere().host)
  s.open(status())
  await reached(s, 'ready')
  await present(present(s.getCtx()).history).settled()
  s.close()
  const db = new Sqlite(join(indexDir(), 'index.db'))
  wholeTimes(db, folder)
  db.prepare("UPDATE org_file_state SET build = 'load:0'").run()
  db.close()
}

/** Each version's subject, newest first. */
const subjects = () =>
  createGit(GIT, join(indexDir(), HISTORY_REPO))
    .runSync(['log', '--format=%s', 'main'])
    .split('\n')
    .filter((s) => s !== '')

const editOutside = (file: string, from: string, to: string) => {
  writeFileSync(file, readFileSync(file, 'utf8').replace(from, to))
}

describe('an open whose kept index can’t serve (#1420)', () => {
  it('is handed to the jobs process: the window is answered at once, and the rows follow', async () => {
    await openedByAnotherLoad()
    const { host, ran } = hostHere()
    const statuses: WorkspaceStatus[] = []
    const s = sessionOn(host, statuses)
    session = s
    s.open(status())
    expect(s.getStatus().status).toBe('opening')
    expect(s.getCtx()).toBeNull()
    await reached(s, 'ready')
    expect(ran).toHaveLength(1)
    expect(contentOf(s, NOTE)).toBe('A note worth keeping')
    const lastOpen = JSON.parse(readFileSync(join(indexDir(), 'last-open.json'), 'utf8')) as { path: string; job?: { path: string } }
    expect(lastOpen).toMatchObject({ path: 'kept', job: { path: 'rebuilt' } })
    expect(statuses.some((x) => x.progress?.phase === 'load')).toBe(true)
  })

  it('records a file changed outside Aleph once, named so', async () => {
    await openedByAnotherLoad()
    const before = subjects()
    editOutside(home, 'A note worth keeping', 'Edited in Emacs')
    const { host, ran } = hostHere()
    const s = sessionOn(host)
    session = s
    s.open(status())
    await reached(s, 'ready')
    expect(ran).toHaveLength(1)
    expect(contentOf(s, NOTE)).toBe('Edited in Emacs')
    await present(present(s.getCtx()).history).settled()
    s.close()
    session = null
    expect(subjects()).toEqual(['1 node changed outside Aleph', ...before])
  })

  it('is one whose trash file another computer wrote while Aleph was closed: its row is in the Trash after', async () => {
    const first = sessionOn(hostHere().host)
    first.open(status())
    await reached(first, 'ready')
    first.close()
    writeFileSync(join(folder, '.aleph', 'trash.org'), LET_GO)
    const { host, ran } = hostHere()
    const s = sessionOn(host)
    session = s
    s.open(status())
    expect(s.getStatus().status).toBe('opening')
    await reached(s, 'ready')
    expect(ran).toHaveLength(1)
    expect(present(s.getCtx()).db.prepare('SELECT count(*) FROM trash').pluck().get()).toBe(1)
  })

  it('is handed over once: an index the job left as it was is built again here', async () => {
    await openedByAnotherLoad()
    const nothing = () => ({ ok: true as const, opened: { path: 'kept' as const, ms: 1, leftOut: [], heldBack: false, documentDone: false } })
    const { host, ran } = hostHere([nothing, nothing])
    const s = sessionOn(host)
    session = s
    s.open(status())
    await reached(s, 'ready')
    expect(ran).toHaveLength(1)
    expect(contentOf(s, NOTE)).toBe('A note worth keeping')
  })
})

describe('with files kept online only (#1420)', () => {
  it('opens offline from Aleph’s copies when every file is as recorded', async () => {
    await openedByAnotherLoad()
    evictBytes(home)
    evictBytes(month)
    const s = sessionOn(hostHere().host)
    session = s
    s.open(status())
    await reached(s, 'ready')
    expect(contentOf(s, NOTE)).toBe('A note worth keeping')
    expect(contentOf(s, PAGE)).toBe('A page of October')
    for (const file of [home, month]) {
      expect(downloadReads(file)).toBe(0)
      expect(isMadeDataless(file)).toBe(true)
    }
    expect(downloadByReading).not.toHaveBeenCalled()
  })

  it('waits in the job for a changed file, and names it changed outside Aleph once it is down', async () => {
    await openedByAnotherLoad()
    const before = subjects()
    editOutside(home, 'A note worth keeping', 'Edited in Emacs')
    makeDataless(month, readFileSync(month, 'utf8').replace('A page of October', 'A page renamed elsewhere'))
    const { host, ran } = hostHere()
    const s = sessionOn(host)
    session = s
    s.open(status())
    expect(s.getStatus().status).toBe('opening')
    await vi.waitFor(() => {
      expect(downloadByReading).toHaveBeenCalledWith(month)
    })
    // Still waiting, its bytes unread.
    expect(s.getStatus().status).toBe('opening')
    expect(downloadReads(month)).toBe(0)
    materialize(month)
    await reached(s, 'ready')
    expect(ran).toHaveLength(1)
    expect(contentOf(s, PAGE)).toBe('A page renamed elsewhere')
    expect(contentOf(s, NOTE)).toBe('Edited in Emacs')
    await present(present(s.getCtx()).history).settled()
    s.close()
    session = null
    // Each outside, one version each, and none of Aleph's own after them.
    expect(subjects()).toEqual(['1 node changed outside Aleph', '1 node changed outside Aleph', ...before])
  })

  it('fails with the file’s name when nothing arrives, the index and the files as they were, and opens once it is back', async () => {
    await openedByAnotherLoad()
    evictBytes(home)
    makeDataless(month, readFileSync(month, 'utf8').replace('A page of October', 'A page renamed elsewhere'))
    const s = sessionOn(hostHere().host)
    session = s
    s.open(status())
    await reached(s, 'unreadable')
    expect(s.getStatus()).toMatchObject({ failedIn: 'load', unreadFile: { path: 'library/2026-10.org', code: 'ONLINE_ONLY' } })
    for (const file of [home, month]) {
      expect(downloadReads(file)).toBe(0)
      expect(isMadeDataless(file)).toBe(true)
    }
    materialize(month)
    s.open(status())
    await reached(s, 'ready')
    expect(contentOf(s, NOTE)).toBe('A note worth keeping')
    expect(contentOf(s, PAGE)).toBe('A page renamed elsewhere')
  }, 20_000)

  it('waits in the job for a trash no index holds, and loads it', async () => {
    const trash = join(folder, '.aleph', 'trash.org')
    mkdirSync(join(folder, '.aleph'), { recursive: true })
    writeFileSync(trash, LET_GO)
    makeDataless(trash)
    const s = sessionOn(hostHere().host)
    session = s
    s.open(status())
    await vi.waitFor(() => {
      expect(downloadByReading).toHaveBeenCalledWith(trash)
    })
    expect(s.getStatus().status).toBe('opening')
    materialize(trash)
    await reached(s, 'ready')
    expect(present(s.getCtx()).db.prepare('SELECT count(*) FROM trash').pluck().get()).toBe(1)
    expect(downloadReads(trash)).toBe(0)
    expect(readFileSync(trash, 'utf8')).toContain('A row let go')
  })

  /** A session whose job waits for the month, changed elsewhere and away. */
  async function waiting(): Promise<{ s: WorkspaceSession; stops: () => number }> {
    await openedByAnotherLoad()
    makeDataless(month, readFileSync(month, 'utf8').replace('A page of October', 'A page renamed elsewhere'))
    const { host, stops } = hostHere()
    const s = sessionOn(host)
    session = s
    s.open(status())
    await vi.waitFor(() => {
      expect(downloadByReading).toHaveBeenCalledWith(month)
    })
    expect(s.getStatus().status).toBe('opening')
    return { s, stops }
  }

  it('a quit while the job waits ends it, lets the workspace go, and loses nothing', async () => {
    const { s, stops } = await waiting()
    const homeText = readFileSync(home, 'utf8')
    s.close()
    session = null
    expect(stops()).toBe(1)
    expect(readFileSync(home, 'utf8')).toBe(homeText)
    expect(isMadeDataless(month)).toBe(true)
    materialize(month)
    const again = sessionOn(hostHere().host)
    session = again
    again.open(status())
    await reached(again, 'ready')
    expect(contentOf(again, PAGE)).toBe('A page renamed elsewhere')
    expect(contentOf(again, NOTE)).toBe('A note worth keeping')
  }, 20_000)

  it('a switch while the job waits opens the other workspace, and the first opens elsewhere', async () => {
    const { s, stops } = await waiting()
    const other = join(root, 'other')
    mkdirSync(other)
    writeFolderText(other, ORG.replace('A note worth keeping', 'In the other workspace'))
    s.open(status(other))
    expect(stops()).toBe(1)
    await reached(s, 'ready')
    expect(contentOf(s, NOTE)).toBe('In the other workspace')
    materialize(month)
    // The first one's lock went with its job: another copy of Aleph takes it.
    const second = sessionOn(hostHere().host, [], 'app-b')
    second.open(status())
    await reached(second, 'ready')
    second.close()
  }, 20_000)
})

// Another computer's log is read at the session's poll (EA13b; backlog #2103): two computers over two copies of the
// folder, the watch hearing nothing, as a synced folder's can, and the clock stepped by hand. A log that grew in this
// computer's copy is read within one poll with nobody typing, and after a save that leaves the session open too.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present } from '@aleph/shared'
import { DocumentFolder } from './document/folder.js'
import { runTakeImport } from './document/take-import.js'
import { asWindow } from './ipc/graph-changed.js'
import { runOpenJob } from './open-job.js'
import { writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/block-edits.js'
import type { JobResult, WorkspaceJob, WorkspaceJobs } from './workspace-jobs.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { FolderSync } from '../../test-support/folder-sync.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  watch: () => Object.assign(new EventEmitter(), { close: () => {} }),
}))

/** The poll's interval (`session/watch.ts`), and a wait past every debounce. */
const POLL_MS = 5000
const SETTLED_MS = 20_000

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Errands
${drawer(NOTE)}*** Later
${drawer(OTHER)}`

let root: string
const open: WorkspaceSession[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-log-poll-'))
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
})

afterEach(() => {
  for (const s of open.splice(0)) s.close()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

const ctxOf = (s: WorkspaceSession) => present(s.getCtx())
const contentOf = (s: WorkspaceSession, id: string) => ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined

/** Two computers in step, the first writing the files; `edit` brings a change of the second's into the first's copy, no poll of the first's since. */
async function two(jobs?: WorkspaceJobs) {
  const dirs = [join(root, 'copy-a'), join(root, 'copy-b')] as const
  for (const d of dirs) mkdirSync(d)
  writeFolderText(dirs[0], ORG)
  const sync = new FolderSync(dirs, 0, root)
  const computer = (name: string, dir: string, host?: WorkspaceJobs) => {
    const none = undefined
    const s = createWorkspaceSession(join(root, `app-${name}`), 'build-1', none, none, none, null, none, none, none, none, none, none, host)
    s.open({ path: join(dir, 'home.org'), dir, status: 'ready' })
    open.push(s)
    return s
  }
  const a = computer('a', dirs[0], jobs)
  await vi.advanceTimersByTimeAsync(SETTLED_MS)
  const first = present(readdirSync(join(dirs[0], '.aleph', 'devices'))[0])
  sync.step()
  const b = computer('b', dirs[1])
  asWindow(1, () => updateBlock(ctxOf(a), NOTE, 'Errands for the week', null))
  for (let i = 0; i < 4; i++) {
    await vi.advanceTimersByTimeAsync(POLL_MS)
    sync.step()
  }
  expect([a.writesFiles(), b.writesFiles(), contentOf(b, NOTE)]).toEqual([true, false, 'Errands for the week'])
  /** The bytes of the second's log in the first's copy of the folder. */
  const logSize = () => {
    const second = present(readdirSync(join(dirs[0], '.aleph', 'devices')).find((d) => d !== first))
    return new DocumentFolder(dirs[0], second).logs().reduce((n, log) => n + log.size, 0)
  }
  const edit = async (text: string) => {
    updateBlock(ctxOf(b), OTHER, text, null)
    await vi.advanceTimersByTimeAsync(SETTLED_MS)
    const before = logSize()
    sync.step()
    expect(logSize()).toBeGreaterThan(before)
    expect(contentOf(a, OTHER)).not.toBe(text)
  }
  return { a, edit }
}

describe('another computer’s log that grew, with nobody typing', () => {
  it('is read within one poll, each time it grows', async () => {
    const { a, edit } = await two()
    for (const text of ['Later this week', 'Later this month', 'Later this year']) {
      await edit(text)
      await vi.advanceTimersByTimeAsync(POLL_MS)
      expect(contentOf(a, OTHER)).toBe(text)
    }
  })

  it('is read within one poll after a save asked for by hand, which leaves the session open', async () => {
    const { a, edit } = await two()
    a.flush()
    await edit('Later this month')
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(contentOf(a, OTHER)).toBe('Later this month')
  })

  it('is imported again when that save stopped its import in the jobs process', async () => {
    vi.stubEnv('ALEPH_TAKE_JOB_BYTES', '0')
    // A jobs process that opens the workspace and imports a take, or while `held` never answers one.
    const imports = { held: false, stopped: 0 }
    const answer = async (job: WorkspaceJob): Promise<JobResult> => {
      if (job.kind === 'open') return { ok: true, opened: await runOpenJob(job, () => {}) }
      return job.kind === 'take' ? { ok: true, take: runTakeImport(job, () => {}) } : { ok: false, error: 'stopped' }
    }
    const { a, edit } = await two({
      run: (job) =>
        job.kind === 'take' && imports.held
          ? {
              done: new Promise<JobResult>(() => {}),
              stop: () => {
                imports.stopped++
              },
            }
          : { done: answer(job), stop: () => {} },
      stop: () => {},
    })
    await edit('Later this month')
    imports.held = true
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(contentOf(a, OTHER)).toBe('Later')
    a.flush()
    expect(imports.stopped).toBe(1)
    imports.held = false
    await vi.advanceTimersByTimeAsync(POLL_MS)
    // The import answers, and lands in steps.
    await vi.advanceTimersByTimeAsync(100)
    expect(contentOf(a, OTHER)).toBe('Later this month')
  })
})

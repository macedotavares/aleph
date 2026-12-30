// A computer closed for longer than a log is kept (backlog #2244): two sessions over two copies of the folder, the clock
// stepped by hand. While one is closed the other goes on for months, and its logs of the first weeks go, since its base
// holds them. The one that comes back takes from that base what no log tells it any more, before it writes a file: in
// one pass, and through the jobs process. The same at the document's level: `document/devices-log-held-back.test.ts`.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present } from '@aleph/shared'
import { DocumentFolder } from './document/folder.js'
import { runTakeImport } from './document/take-import.js'
import { asWindow } from './ipc/graph-changed.js'
import { runOpenJob } from './open-job.js'
import { writeFolderText } from './org-sync/test-support.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import type { JobResult, WorkspaceJob, WorkspaceJobs } from './workspace-jobs.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { FolderSync } from '../../test-support/folder-sync.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  watch: () => Object.assign(new EventEmitter(), { close: () => {} }),
}))

const DAY = 24 * 3600 * 1000
const POLL_MS = 5000
const HOME = '00000000-0000-0000-0000-000000000008'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Errands
${drawer(NOTE)}*** Later
${drawer(OTHER)}`

let root: string
let dirs: readonly [string, string]
const open: WorkspaceSession[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-long-absence-'))
  dirs = [join(root, 'copy-a'), join(root, 'copy-b')]
  for (const d of dirs) mkdirSync(d)
  writeFolderText(dirs[0], ORG)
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
const homeIn = (dir: string) => readFileSync(join(dir, 'home.org'), 'utf8')

function computer(name: string, dir: string, jobs?: WorkspaceJobs): WorkspaceSession {
  const none = undefined
  const s = createWorkspaceSession(join(root, `app-${name}`), 'build-1', none, none, none, null, none, none, none, none, none, none, jobs)
  s.open({ path: join(dir, 'home.org'), dir, status: 'ready' })
  open.push(s)
  return s
}

/** The jobs process, in this one; the kinds it ran. */
function jobsHere(): { jobs: WorkspaceJobs; ran: string[] } {
  const ran: string[] = []
  const answer = async (job: WorkspaceJob): Promise<JobResult> => {
    ran.push(job.kind)
    if (job.kind === 'open') return { ok: true, opened: await runOpenJob(job, () => {}) }
    return job.kind === 'take' ? { ok: true, take: runTakeImport(job, () => {}) } : { ok: false, error: 'stopped' }
  }
  return { jobs: { run: (job) => ({ done: answer(job), stop: () => {} }), stop: () => {} }, ran }
}

describe('a computer opened again after four months (#2244)', () => {
  it.each([
    ['in one pass', undefined],
    ['through the jobs process', jobsHere()],
  ])('has every edit made meanwhile, and writes none of them out of the files, %s', async (_how, host) => {
    // Any byte that waits goes through the jobs process, where there is one.
    vi.stubEnv('ALEPH_TAKE_JOB_BYTES', '1')
    const sync = new FolderSync(dirs, 0, root)
    const polls = async (n: number) => {
      for (let i = 0; i < n; i++) {
        await vi.advanceTimersByTimeAsync(POLL_MS)
        sync.step()
      }
    }
    const a = computer('a', dirs[0])
    await polls(4)
    const first = present(readdirSync(join(dirs[0], '.aleph', 'devices'))[0])
    const b = computer('b', dirs[1])
    asWindow(1, () => updateBlock(ctxOf(a), NOTE, 'Errands for the week', null))
    await polls(5)
    expect(contentOf(b, NOTE)).toBe('Errands for the week')

    open.splice(open.indexOf(a), 1)
    a.close()
    sync.step()
    for (let day = 10; day <= 130; day += 10) {
      vi.setSystemTime(Date.now() + 10 * DAY)
      asWindow(1, () => {
        if (day === 10) updateBlock(ctxOf(b), OTHER, 'Call the plumber', null)
        else if (day < 40) createBlock(ctxOf(b), `Row of day ${String(day)}`, null, HOME, `z${String(day)}`)
        else updateBlock(ctxOf(b), NOTE, `Errands, day ${String(day)}`, null)
      })
      // Two saves apart: a save writes the base, and one past the upkeep's ten minutes takes the old logs away.
      await polls(4)
      vi.setSystemTime(Date.now() + 11 * 60_000)
      asWindow(1, () => updateBlock(ctxOf(b), NOTE, `Errands, day ${String(day)}, later`, null))
      await polls(4)
    }
    const second = present(readdirSync(join(dirs[0], '.aleph', 'devices')).find((d) => d !== first))
    const left = new DocumentFolder(dirs[0], second).logs().map((l) => l.day)
    expect(left.length).toBeGreaterThan(0)
    expect(present(left[0]) > '2026-11/01', `the first weeks' logs are gone: ${left.join(', ')}`).toBe(true)

    const back = computer('a', dirs[0], host?.jobs)
    await polls(6)
    expect(contentOf(back, OTHER)).toBe('Call the plumber')
    // It is used, takes the role, and writes the files.
    asWindow(1, () => updateBlock(ctxOf(back), NOTE, 'Errands, back home', null))
    await polls(40)
    expect(back.writesFiles()).toBe(true)
    for (const dir of dirs) {
      expect(homeIn(dir)).toContain('Errands, back home')
      for (const text of ['Call the plumber', 'Row of day 20', 'Row of day 30']) expect(homeIn(dir), text).toContain(text)
    }
    expect(contentOf(b, OTHER)).toBe('Call the plumber')
    expect(host?.ran ?? ['take'], 'the kinds of job it ran').toContain('take')
  })
})

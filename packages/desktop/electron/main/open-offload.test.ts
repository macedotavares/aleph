// The first open through the jobs process (EA15b part 8a,
// docs/plans/ea15-the-budgets.md, Part 8): a workspace whose index can only
// be rebuilt answers the window at once (`opening`), builds in the job, and
// serves on the kept index the job left. The main side of the open reads no
// file text: the job does, and the continuation finds a kept index.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { WorkspaceStatus } from '@aleph/shared'
import { runOpenJob } from './open-job.js'
import { workspaceIndexDir } from './workspace-index.js'
import { writeFolderText } from './org-sync/test-support.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import type { JobResult, WorkspaceJob, WorkspaceJobs } from './workspace-jobs.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note worth keeping
${drawer(NOTE)}`

let root: string
let folder: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-open-offload-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
})

afterEach(() => {
  session?.close()
  session = null
  rmSync(root, { recursive: true, force: true })
})

const status = (dir = folder): WorkspaceStatus => ({ path: join(dir, 'home.org'), dir, status: 'ready' })

/** A host that runs each job in this process, a turn of the event loop later, as the real one runs it apart. */
function hostHere(runs: Array<(job: WorkspaceJob) => JobResult> = []) {
  const ran: WorkspaceJob[] = []
  let stops = 0
  const host: WorkspaceJobs = {
    run(job, onProgress) {
      ran.push(job)
      let stopped = false
      const done = new Promise<JobResult>(resolve => {
        setImmediate(() => {
          if (stopped) return resolve({ ok: false, error: 'stopped' })
          const planted = runs.shift()
          if (planted !== undefined) return resolve(planted(job))
          try {
            if (job.kind !== 'open') throw new Error(`no ${job.kind} jobs in this test`)
            resolve({ ok: true, opened: runOpenJob(job, p => onProgress?.(p)) })
          } catch (err) {
            resolve({ ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        })
      })
      return {
        done,
        stop: () => {
          stopped = true
          stops++
        },
      }
    },
    stop() {},
  }
  return { host, ran, stops: () => stops }
}

/** A session on `host`, hearing each status; the other threads stay in-process as the tests run them. */
function sessionOn(host: WorkspaceJobs, statuses: WorkspaceStatus[], rebuilt: boolean[] = []) {
  return createWorkspaceSession(
    join(root, 'app'),
    'build-1',
    files => {
      rebuilt.push(files.rebuilt)
      return null
    },
    undefined,
    undefined,
    null,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    host,
    s => void statuses.push(s),
  )
}

const ready = async (s: WorkspaceSession) => {
  await vi.waitFor(() => expect(s.getStatus().status).toBe('ready'), { timeout: 5000 })
}

describe('the first open through the jobs process', () => {
  it('answers at once, builds in the job, and serves on the index the job left', async () => {
    const { host, ran } = hostHere()
    const statuses: WorkspaceStatus[] = []
    const rebuilt: boolean[] = []
    const s = sessionOn(host, statuses, rebuilt)
    session = s
    s.open(status())
    // The open returned with the job still running: the window is answered.
    expect(s.getStatus().status).toBe('opening')
    expect(s.getCtx()).toBeNull()
    await ready(s)
    expect(ran.map(j => j.kind)).toEqual(['open'])
    // The continuation opened the kept index the job built, in this process.
    const ctx = s.getCtx()!
    expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)).toBe('A note worth keeping')
    const lastOpen = JSON.parse(readFileSync(join(workspaceIndexDir(join(root, 'app'), folder), 'last-open.json'), 'utf8')) as {
      path: string
      job?: { path: string }
    }
    expect(lastOpen.path).toBe('kept')
    expect(lastOpen.job?.path).toBe('rebuilt')
    // The window heard the opening state, the job's phases, then the landing.
    expect(statuses[0]!.status).toBe('opening')
    expect(statuses.at(-1)!.status).toBe('ready')
    expect(statuses.some(x => x.progress?.phase === 'load')).toBe(true)
    // The semantic index treats the job's build as a rebuild: every vector checked.
    expect(rebuilt).toEqual([true])
  })

  it('a relaunch on the kept index runs in this process, with no job', async () => {
    const { host, ran } = hostHere()
    const s = sessionOn(host, [])
    session = s
    s.open(status())
    await ready(s)
    s.close()
    const rebuilt: boolean[] = []
    const again = sessionOn(host, [], rebuilt)
    session = again
    again.open(status())
    // Opened in place: ready on return, one job in the whole test.
    expect(again.getStatus().status).toBe('ready')
    expect(ran.length).toBe(1)
    expect(rebuilt).toEqual([false])
  })

  it('Rebuild Index goes through the job and serves again', async () => {
    const { host, ran } = hostHere()
    const s = sessionOn(host, [])
    session = s
    s.open(status())
    await ready(s)
    s.open(s.getStatus(), { rebuild: true })
    expect(s.getStatus().status).toBe('opening')
    await ready(s)
    expect(ran.length).toBe(2)
    expect(ran[1]).toMatchObject({ kind: 'open', rebuild: true })
    expect(s.getCtx()!.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)).toBe('A note worth keeping')
  })

  it('a switch while the job runs stops it, and the next workspace serves', async () => {
    const other = join(root, 'other')
    mkdirSync(other, { recursive: true })
    writeFolderText(other, ORG)
    const { host, ran, stops } = hostHere()
    const s = sessionOn(host, [])
    session = s
    s.open(status())
    expect(s.getStatus().status).toBe('opening')
    s.open(status(other))
    expect(stops()).toBe(1)
    await ready(s)
    expect(s.getStatus().dir).toBe(other)
    expect(ran.length).toBe(2)
    // The first workspace's lock went with its job: it opens elsewhere.
    const statuses: WorkspaceStatus[] = []
    const second = sessionOn(hostHere().host, statuses)
    second.open(status())
    await ready(second)
    second.close()
  })

  it('a failed job leaves the workspace unreadable and the files as they were', async () => {
    const before = readFileSync(join(folder, 'home.org'), 'utf8')
    const { host } = hostHere([() => ({ ok: false, error: 'the job broke' })])
    const statuses: WorkspaceStatus[] = []
    const s = sessionOn(host, statuses)
    session = s
    s.open(status())
    await vi.waitFor(() => expect(s.getStatus().status).toBe('unreadable'), { timeout: 5000 })
    expect(readFileSync(join(folder, 'home.org'), 'utf8')).toBe(before)
    expect(statuses.map(x => x.status)).toEqual(['opening', 'unreadable'])
  })
})

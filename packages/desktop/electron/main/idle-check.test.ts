// The idle check by file (EA12a, docs/plans/ea12-the-folder-of-org-files.md,
// §2): at a quiet stretch it renders the files the saves wrote since it last
// ran, each alone from the index, and writes the full render when one is
// apart from what it was given. A file no save touched is not read. At quit
// a write that forgot to ask for its save still reaches the files.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFolderText } from './org-sync/test-support.js'
import { blobId, readOrgFileRecords } from './org-file-state.js'
import { updateBlock } from './services/blocks.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { runCheckJob } from './check-job.js'
import { runOpenJob } from './open-job.js'
import type { JobResult, WorkspaceJob, WorkspaceJobs } from './workspace-jobs.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'ef000000-0000-4000-a000-000000000001'
const DAY_ROW = 'ef000000-0000-4000-a000-000000000005'
const stamp = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
${drawer('ef000000-0000-4000-a000-000000000002')}**** 2026-10 October
${drawer('ef000000-0000-4000-a000-000000000003')}***** 2026-10-08 Thursday
${drawer('ef000000-0000-4000-a000-000000000004')}****** Written on the day
${drawer(DAY_ROW)}`

let root: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-idle-check-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), ORG)
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})

const folder = () => join(root, 'workspace')

function start(): WorkspaceSession {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open({ path: join(folder(), 'home.org'), dir: folder(), status: 'ready' })
  session = s
  return s
}

/** The record of `path` made to name another text, as a save that went astray would leave it. */
function astray(s: WorkspaceSession, path: string): void {
  s.getCtx()!.db.prepare('UPDATE org_files SET blob = ? WHERE path = ?').run('0'.repeat(40), path)
}

const recorded = (s: WorkspaceSession, path: string) => readOrgFileRecords(s.getCtx()!.db).get(path)?.blob
const onDisk = (path: string) => blobId(readFileSync(join(folder(), path), 'utf8'))

describe('the idle check by file', () => {
  it('renders the files the saves wrote, and no other; one apart takes the full render, which puts every file right', async () => {
    const s = start()
    await vi.advanceTimersByTimeAsync(70_000)
    const ctx = s.getCtx()!

    // The save writes home.org, and leaves the month's file alone: the check doesn't read it.
    updateBlock(ctx, NOTE, 'Typed in Aleph', null)
    await vi.advanceTimersByTimeAsync(2_000)
    astray(s, 'calendar/2026-10.org')
    await vi.advanceTimersByTimeAsync(40_000)
    expect(recorded(s, 'home.org')).toBe(onDisk('home.org'))
    expect(recorded(s, 'calendar/2026-10.org')).toBe('0'.repeat(40))

    // A save of home.org that went astray: the check finds it apart, and the full render writes what it finds.
    updateBlock(ctx, NOTE, 'Typed again', null)
    await vi.advanceTimersByTimeAsync(2_000)
    astray(s, 'home.org')
    await vi.advanceTimersByTimeAsync(40_000)
    expect(recorded(s, 'home.org')).toBe(onDisk('home.org'))
    expect(readFileSync(join(folder(), 'home.org'), 'utf8')).toContain('Typed again')
    expect(recorded(s, 'calendar/2026-10.org')).toBe(onDisk('calendar/2026-10.org'))
  })

  it('takes a write that forgot to ask for its save at quit', async () => {
    const s = start()
    await vi.advanceTimersByTimeAsync(70_000)
    s.getCtx()!.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Changed with no save asked', DAY_ROW)
    s.close()
    session = null
    expect(readFileSync(join(folder(), 'calendar', '2026-10.org'), 'utf8')).toContain('Changed with no save asked')
  })
})

describe('the idle check through the jobs process (EA15b part 8d)', () => {
  /** A host that runs the check job in this process, a turn later, as the real one runs it apart. */
  function hostHere() {
    const ran: WorkspaceJob[] = []
    const host: WorkspaceJobs = {
      run(job) {
        ran.push(job)
        const done = new Promise<JobResult>(resolve => {
          setImmediate(() => {
            try {
              if (job.kind === 'check') resolve({ ok: true, check: runCheckJob(job) })
              else if (job.kind === 'open') resolve({ ok: true, opened: runOpenJob(job, () => {}) })
              else throw new Error(`no ${job.kind} jobs in this test`)
            } catch (err) {
              resolve({ ok: false, error: err instanceof Error ? err.message : String(err) })
            }
          })
        })
        return { done, stop: () => {} }
      },
      stop() {},
    }
    return { host, ran }
  }

  /** The job's setImmediate (faked with the timers here), its answer's microtasks, and the continuation's, flushed. */
  const landed = async () => {
    for (let i = 0; i < 4; i++) await vi.advanceTimersByTimeAsync(1)
  }

  function startOn(host: WorkspaceJobs): WorkspaceSession {
    const s = createWorkspaceSession(
      join(root, 'app'),
      'build-1',
      undefined,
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
    )
    s.open({ path: join(folder(), 'home.org'), dir: folder(), status: 'ready' })
    session = s
    return s
  }

  it('a clean check runs in the job and writes nothing', async () => {
    const { host, ran } = hostHere()
    const s = startOn(host)
    await landed()
    await vi.advanceTimersByTimeAsync(70_000)
    const ctx = s.getCtx()!
    updateBlock(ctx, NOTE, 'Typed in Aleph', null)
    await vi.advanceTimersByTimeAsync(2_000)
    const written = readFileSync(join(folder(), 'home.org'), 'utf8')
    await vi.advanceTimersByTimeAsync(31_000)
    await landed()
    expect(ran.map(j => j.kind)).toEqual(['open', 'check'])
    expect((ran[1] as { paths: string[] }).paths).toContain('home.org')
    // Clean: the file stands as the save left it, and nothing was rendered here.
    expect(readFileSync(join(folder(), 'home.org'), 'utf8')).toBe(written)
    expect(written).toContain('Typed in Aleph')
  })

  it('a record astray is found by the job and healed by the full render here', async () => {
    const { host, ran } = hostHere()
    const s = startOn(host)
    await landed()
    await vi.advanceTimersByTimeAsync(70_000)
    const ctx = s.getCtx()!
    updateBlock(ctx, NOTE, 'Typed again', null)
    await vi.advanceTimersByTimeAsync(2_000)
    astray(s, 'home.org')
    await vi.advanceTimersByTimeAsync(31_000)
    await landed()
    expect(ran.length).toBeGreaterThan(0)
    expect(recorded(s, 'home.org')).toBe(onDisk('home.org'))
    expect(readFileSync(join(folder(), 'home.org'), 'utf8')).toContain('Typed again')
  })
})

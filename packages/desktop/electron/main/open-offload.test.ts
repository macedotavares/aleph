// The first open through the jobs process (EA15b part 8a,
// docs/plans/ea15-the-budgets.md, Part 8): a workspace whose index can only
// be rebuilt answers the window at once (`opening`), builds in the job, and
// serves on the kept index the job left. The main side of the open reads no
// file text: the job does, and the continuation finds a kept index.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { globSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type WorkspaceStatus } from '@aleph/shared'
import { DocumentFolder } from './document/folder.js'
import { runRejoinImport } from './document/rejoin.js'
import { runTakeImport } from './document/take-import.js'
import { runOpenJob } from './open-job.js'
import { askCloudForFile } from './platform.js'
import { download, evict } from '../../test-support/icloud-placeholders.js'
import { workspaceIndexDir } from './workspace-index.js'
import { writeFolderText } from './org-sync/test-support.js'
import { createBlock } from './services/block-edits.js'
import { positionAfterLast } from './services/positions.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import type { JobProgress, JobResult, WorkspaceJob, WorkspaceJobs } from './workspace-jobs.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
// iCloud asked for a file it keeps online only (#1392): a test downloads what it asks for.
vi.mock('./platform.js', async (original) => ({ ...(await original<typeof import('./platform.js')>()), askCloudForFile: vi.fn() }))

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
  vi.mocked(askCloudForFile).mockReset()
})

/** The packs of every base in the folder, each made a placeholder as iCloud's macOS 13 leaves a file it keeps online only, and iCloud's download of each file asked for. */
function evictBases(): string[] {
  const packs = globSync(join(folder, '.aleph', 'document', '*', 'pack-*.loro'))
  for (const pack of packs) evict(pack)
  vi.mocked(askCloudForFile).mockImplementation((...files: string[]) => {
    for (const file of files) download(file)
  })
  return packs
}

const status = (dir = folder): WorkspaceStatus => ({ path: join(dir, 'home.org'), dir, status: 'ready' })

/** A host that runs each job in this process, a turn of the event loop later, as the real one runs it apart. */
function hostHere(runs: Array<(job: WorkspaceJob, progress: (p: JobProgress) => void) => JobResult> = []) {
  const ran: WorkspaceJob[] = []
  const results: JobResult[] = []
  let stops = 0
  const host: WorkspaceJobs = {
    run(job, onProgress) {
      ran.push(job)
      let stopped = false
      const done = new Promise<JobResult>(resolve => {
        setImmediate(() => {
          const settle = (result: JobResult) => {
            results.push(result)
            resolve(result)
          }
          if (stopped) { settle({ ok: false, error: 'stopped' }); return }
          const planted = runs.shift()
          if (planted !== undefined) {
            settle(
              planted(job, p => {
                onProgress?.(p)
              }),
            ); return
          }
          try {
            if (job.kind === 'open') {
              runOpenJob(job, p => onProgress?.(p)).then(
                (opened) => { settle({ ok: true, opened }) },
                (err: unknown) => { settle({ ok: false, error: err instanceof Error ? err.message : String(err) }) },
              )
            } else if (job.kind === 'take') {
              const run = job.rejoin === undefined ? runTakeImport : runRejoinImport
              settle({
                ok: true,
                take: run(job, p => {
                  onProgress?.(p)
                }),
              })
            }
            else throw new Error(`no ${job.kind} jobs in this test`)
          } catch (err) {
            settle({ ok: false, error: err instanceof Error ? err.message : String(err) })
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
    stop() { /* a stand-in job: nothing to stop */ },
  }
  return { host, ran, results, stops: () => stops }
}

/** A session on `host`, hearing each status; the other threads stay in-process as the tests run them. */
function sessionOn(host: WorkspaceJobs, statuses: WorkspaceStatus[], rebuilt: boolean[] = [], appDir = join(root, 'app')) {
  return createWorkspaceSession(
    appDir,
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
  await vi.waitFor(() => { expect(s.getStatus().status).toBe('ready') }, { timeout: 5000 })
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
    const ctx = present(s.getCtx())
    expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)).toBe('A note worth keeping')
    const lastOpen = JSON.parse(readFileSync(join(workspaceIndexDir(join(root, 'app'), folder), 'last-open.json'), 'utf8')) as {
      path: string
      job?: { path: string }
    }
    expect(lastOpen.path).toBe('kept')
    expect(lastOpen.job?.path).toBe('rebuilt')
    // The window heard the opening state, the job's phases, then the landing.
    expect(present(statuses[0]).status).toBe('opening')
    expect(present(statuses.at(-1)).status).toBe('ready')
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
    expect(present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)).toBe('A note worth keeping')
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

  it('a second computer joins in the job, and its rows stay single', async () => {
    // Computer A opens, writes, and leaves a base in the folder.
    const a = sessionOn(hostHere().host, [])
    session = a
    a.open(status())
    await ready(a)
    const aCtx = present(a.getCtx())
    const made = createBlock(aCtx, 'Written on the first computer', null, HOME, positionAfterLast(aCtx.db, HOME)).block.id
    a.flush()
    const docFolder = new DocumentFolder(folder, 'probe')
    await vi.waitFor(() => { expect(docFolder.latestBase()).not.toBeNull() }, { timeout: 10_000 })
    a.close()
    session = null
    // Computer C: its own app data, no index and no document. The job builds
    // the index, then joins the document from the base and the logs.
    const c = hostHere()
    const sC = sessionOn(c.host, [], [], join(root, 'app-c'))
    session = sC
    sC.open(status())
    expect(sC.getStatus().status).toBe('opening')
    await ready(sC)
    const last = present(c.results.at(-1))
    expect(last).toMatchObject({ ok: true, opened: { path: 'rebuilt', documentDone: true } })
    const cCtx = present(sC.getCtx())
    expect(cCtx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(made)).toBe('Written on the first computer')
    // Its own edit reaches its log, for the first computer to take.
    createBlock(cCtx, 'Written on the second computer', null, HOME, positionAfterLast(cCtx.db, HOME))
    sC.flush()
    sC.close()
    session = null
    // A takes C's writes at its next open. A join that had seeded its own
    // document would land every row twice; each stands once.
    const again = sessionOn(hostHere().host, [])
    session = again
    again.open(status())
    await ready(again)
    const db = present(again.getCtx()).db
    await vi.waitFor(() => {
      expect(db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('Written on the second computer')).toBe(1)
    }, { timeout: 10_000 })
    expect(db.prepare('SELECT count(*) FROM placements WHERE block_id = ?').pluck().get(made)).toBe(1)
    expect(db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('A note worth keeping')).toBe(1)
  })

  it("another device's change past the threshold is imported in the job and applied in ticks", async () => {
    process.env['ALEPH_TAKE_JOB_BYTES'] = '1'
    try {
      // Computer A opens, writes, and leaves a base; computer C joins and edits.
      const a = sessionOn(hostHere().host, [])
      session = a
      a.open(status())
      await ready(a)
      const aCtx = a.getCtx()
      if (aCtx === null) throw new Error('computer A has no workspace open')
      const made = createBlock(aCtx, 'Written on the first computer', null, HOME, positionAfterLast(aCtx.db, HOME)).block.id
      a.flush()
      const docFolder = new DocumentFolder(folder, 'probe')
      await vi.waitFor(
        () => {
          expect(docFolder.latestBase()).not.toBeNull()
        },
        { timeout: 10_000 },
      )
      a.close()
      session = null
      const c = hostHere()
      const sC = sessionOn(c.host, [], [], join(root, 'app-c'))
      session = sC
      sC.open(status())
      await ready(sC)
      const cCtx = present(sC.getCtx())
      createBlock(cCtx, 'Written on the second computer', null, HOME, positionAfterLast(cCtx.db, HOME))
      sC.flush()
      sC.close()
      session = null
      // A reopens: C's change crosses the threshold, so the job imports it
      // and the session applies it in ticks.
      const back = hostHere()
      const again = sessionOn(back.host, [])
      session = again
      again.open(status())
      await ready(again)
      const db = present(again.getCtx()).db
      await vi.waitFor(() => {
        expect(db.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('Written on the second computer')).toBe(1)
      }, { timeout: 10_000 })
      expect(back.ran.some(j => j.kind === 'take')).toBe(true)
      expect(db.prepare('SELECT count(*) FROM placements WHERE block_id = ?').pluck().get(made)).toBe(1)
      // The landing asked for a save: the files hold the change once it lands.
      again.flush()
      expect(readFileSync(join(folder, 'home.org'), 'utf8')).toContain('Written on the second computer')
    } finally {
      delete process.env['ALEPH_TAKE_JOB_BYTES']
    }
  })

  // The gate is some 55 rows of log (EA15b part 7): a change of a hundred
  // rows held the main process a tenth of a second or more in one pass.
  it("another device's change of a hundred rows goes through the job, with no switch set", async () => {
    const a = sessionOn(hostHere().host, [])
    session = a
    a.open(status())
    await ready(a)
    a.flush()
    const docFolder = new DocumentFolder(folder, 'probe')
    await vi.waitFor(() => { expect(docFolder.latestBase()).not.toBeNull() }, { timeout: 10_000 })
    a.close()
    session = null
    const sC = sessionOn(hostHere().host, [], [], join(root, 'app-c'))
    session = sC
    sC.open(status())
    await ready(sC)
    const cCtx = present(sC.getCtx())
    cCtx.db.transaction(() => {
      for (let i = 0; i < 100; i++) createBlock(cCtx, `Row ${i} written on the second computer`, null, HOME, positionAfterLast(cCtx.db, HOME))
    })()
    sC.flush()
    sC.close()
    session = null
    const back = hostHere()
    const again = sessionOn(back.host, [])
    session = again
    again.open(status())
    await ready(again)
    const db = present(again.getCtx()).db
    await vi.waitFor(() => {
      expect(db.prepare("SELECT count(*) FROM blocks WHERE content LIKE 'Row % written on the second computer'").pluck().get()).toBe(100)
    }, { timeout: 20_000 })
    expect(back.ran.some(j => j.kind === 'take')).toBe(true)
    again.flush()
    expect(readFileSync(join(folder, 'home.org'), 'utf8')).toContain('Row 99 written on the second computer')
  })

  it('an index landed whose document never joined is joined at the next open: the crash seam repaired', async () => {
    // Computer A leaves a base; computer C opens whole, then loses its
    // document (a stop between the index landing and the join leaves this).
    const a = sessionOn(hostHere().host, [])
    session = a
    a.open(status())
    await ready(a)
    a.flush()
    const docFolder = new DocumentFolder(folder, 'probe')
    await vi.waitFor(() => { expect(docFolder.latestBase()).not.toBeNull() }, { timeout: 10_000 })
    a.close()
    session = null
    const cApp = join(root, 'app-c')
    const first = hostHere()
    const sC = sessionOn(first.host, [], [], cApp)
    session = sC
    sC.open(status())
    await ready(sC)
    sC.close()
    session = null
    for (const file of globSync(join(workspaceIndexDir(cApp, folder), 'document.db*'))) rmSync(file, { force: true })
    // The next open finds the kept index and the unjoined document, and the
    // job joins without a rebuild.
    const second = hostHere()
    const againC = sessionOn(second.host, [], [], cApp)
    session = againC
    againC.open(status())
    expect(againC.getStatus().status).toBe('opening')
    await ready(againC)
    expect(present(second.results.at(-1))).toMatchObject({ ok: true, opened: { path: 'kept', documentDone: true } })
    expect(present(againC.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)).toBe('A note worth keeping')
  })

  it('a failed job leaves the workspace unreadable and the files as they were', async () => {
    const before = readFileSync(join(folder, 'home.org'), 'utf8')
    const { host } = hostHere([() => ({ ok: false, error: 'the job broke' })])
    const statuses: WorkspaceStatus[] = []
    const s = sessionOn(host, statuses)
    session = s
    s.open(status())
    await vi.waitFor(() => { expect(s.getStatus().status).toBe('unreadable') }, { timeout: 5000 })
    expect(readFileSync(join(folder, 'home.org'), 'utf8')).toBe(before)
    expect(statuses.map(x => x.status)).toEqual(['opening', 'unreadable'])
    expect(s.getStatus().failedIn).toBeUndefined()
  })

  it('a job that fails after a phase began says the phase it stopped in (EA15d)', async () => {
    const { host } = hostHere([
      (_job, progress) => {
        progress({ phase: 'history' })
        progress({ phase: 'load' })
        progress({ phase: 'join' })
        return { ok: false, error: 'the job broke' }
      },
    ])
    const statuses: WorkspaceStatus[] = []
    const s = sessionOn(host, statuses)
    session = s
    s.open(status())
    await vi.waitFor(
      () => {
        expect(s.getStatus().status).toBe('unreadable')
      },
      { timeout: 5000 },
    )
    expect(s.getStatus()).toMatchObject({ status: 'unreadable', failedIn: 'join' })
    expect(statuses.at(-1)).toMatchObject({ status: 'unreadable', failedIn: 'join' })
    expect(statuses.at(-1)?.progress).toBeUndefined()
  })

  /** A computer seeds apart while the base is away, then `bringBack` puts the base back, and it joins the first computer's document again. */
  async function seededApartThenBack(bringBack: (documentDir: string, held: string) => void): Promise<void> {
    // The base held away: the second computer must not wait on it, and seeds its own document.
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '0')
    try {
      // Computer A opens, writes, and leaves a base in the folder.
      const a = sessionOn(hostHere().host, [])
      a.open(status())
      await ready(a)
      const aCtx = present(a.getCtx())
      createBlock(aCtx, 'Written on the first computer', null, HOME, positionAfterLast(aCtx.db, HOME))
      a.flush()
      const docFolder = new DocumentFolder(folder, 'probe')
      await vi.waitFor(() => { expect(docFolder.latestBase()).not.toBeNull() }, { timeout: 10_000 })
      // The base has not reached computer C: it seeds its own document.
      const documentDir = join(folder, '.aleph', 'document')
      renameSync(documentDir, join(root, 'held-base'))
      const c = hostHere()
      const sC = sessionOn(c.host, [], [], join(root, 'app-c'))
      session = sC
      sC.open(status())
      await ready(sC)
      expect(c.ran.some(j => j.kind === 'take')).toBe(false)
      // The base arrives, then A writes again: C hears A's log and joins A's document.
      bringBack(documentDir, join(root, 'held-base'))
      createBlock(aCtx, 'Written on the first after the second came', null, HOME, positionAfterLast(aCtx.db, HOME))
      a.flush()
      const cCtx = sC.getCtx()
      if (cCtx === null) throw new Error('computer C has no workspace open')
      const cDb = cCtx.db
      await vi.waitFor(
        () => {
          expect(cDb.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('Written on the first after the second came')).toBe(1)
        },
        { timeout: 20_000 },
      )
      expect(c.ran.some(j => j.kind === 'take' && j.rejoin !== undefined)).toBe(true)
      expect(cDb.prepare('SELECT count(*) FROM blocks WHERE content = ?').pluck().get('Written on the first computer')).toBe(1)
      a.close()
    } finally {
      vi.unstubAllEnvs()
    }
  }

  it('a computer that seeded apart joins again through the take job, and the window hears it as a device take (#1378)', async () => {
    await seededApartThenBack((documentDir, held) => {
      renameSync(held, documentDir)
    })
    expect(askCloudForFile, 'nothing kept online only, nothing asked for').not.toHaveBeenCalled()
  }, 60_000)

  it('an apart computer asks for an older base iCloud keeps online only, and joins it once downloaded (#1392)', async () => {
    await seededApartThenBack((documentDir, held) => {
      renameSync(held, documentDir)
      expect(evictBases().length).toBeGreaterThan(0)
    })
    expect(askCloudForFile).toHaveBeenCalled()
  }, 60_000)
})

describe('a computer new to the folder waits for the base (#1365, #1378)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const probe = () => new DocumentFolder(folder, 'probe')
  /** The seed each device's file names, by device. */
  const seeds = () => new Map(probe().others().map(d => [d, probe().readDevice(d)?.seed]))

  /** Computer A opens the folder, writes, leaves a whole base, and closes. Its base. */
  async function firstWithBase(): Promise<{ seed: string; version: string; device: string }> {
    const a = sessionOn(hostHere().host, [], [], join(root, 'app-a'))
    a.open(status())
    await ready(a)
    const ctx = a.getCtx()
    if (ctx === null) throw new Error('computer A has no workspace open')
    createBlock(ctx, 'Written on the first computer', null, HOME, positionAfterLast(ctx.db, HOME))
    a.flush()
    await vi.waitFor(
      () => {
        expect(probe().latestBase()).not.toBeNull()
      },
      { timeout: 10_000 },
    )
    a.close()
    const base = probe().latestBase()
    const [device] = probe().others()
    if (base === null || device === undefined) throw new Error('computer A left no base')
    return { seed: base.seed, version: base.version, device }
  }

  /** Computer B, with its own app data, opening the folder; the statuses it told. */
  function second(): { b: WorkspaceSession; statuses: WorkspaceStatus[] } {
    const statuses: WorkspaceStatus[] = []
    const b = sessionOn(hostHere().host, statuses, [], join(root, 'app-b'))
    session = b
    b.open(status())
    return { b, statuses }
  }

  /** B's own seed, once its device file names one. */
  async function seedOfB(a: string): Promise<string | undefined> {
    let seed: string | undefined
    await vi.waitFor(
      () => {
        const other = [...seeds()].find(([d]) => d !== a)
        expect(other?.[1]).toBeDefined()
        seed = other?.[1]
      },
      { timeout: 10_000 },
    )
    return seed
  }

  const baseHeard = (statuses: WorkspaceStatus[]) => statuses.some(s => s.progress?.phase === 'base')

  it('waits on the opening state while a base arrives, and joins it in the job once whole', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '10000')
    const a = await firstWithBase()
    const pack = join(folder, '.aleph', 'document', a.version, 'pack-05.loro')
    renameSync(pack, join(root, 'pack-05.loro'))
    const { b, statuses } = second()
    await vi.waitFor(
      () => {
        expect(b.getStatus()).toMatchObject({ status: 'opening', progress: { phase: 'base', done: 63, total: 64, unit: 'files' } })
      },
      { timeout: 5000 },
    )
    renameSync(join(root, 'pack-05.loro'), pack)
    await ready(b)
    const join_ = statuses.findIndex(s => s.progress?.phase === 'join')
    expect(join_, 'the join ran in the job').toBeGreaterThan(statuses.findIndex(s => s.progress?.phase === 'base'))
    expect(await seedOfB(a.device), 'B joined A’s document').toBe(a.seed)
  }, 30_000)

  it('asks for a base iCloud keeps online only, and joins it before its limit (#1392)', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '10000')
    const a = await firstWithBase()
    expect(evictBases().length).toBeGreaterThan(0)
    const { b } = second()
    await ready(b)
    expect(askCloudForFile).toHaveBeenCalled()
    expect(await seedOfB(a.device), 'B joined A’s document').toBe(a.seed)
  }, 30_000)

  it('waits while another device’s log past the base is kept online only, and asks for it (#1392)', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '10000')
    await firstWithBase()
    const [device] = probe().others()
    const log = device === undefined ? undefined : probe().logs(device).at(-1)?.path
    if (log === undefined) throw new Error('computer A left no log')
    evict(log)
    vi.mocked(askCloudForFile).mockImplementation((...files: string[]) => {
      for (const file of files) download(file)
    })
    const { b, statuses } = second()
    await ready(b)
    expect(baseHeard(statuses), 'it waited for the log').toBe(true)
    expect(askCloudForFile).toHaveBeenCalledWith(log)
  }, 30_000)

  it('skipped, it starts its own document at once', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '60000')
    const a = await firstWithBase()
    renameSync(join(folder, '.aleph', 'document'), join(root, 'held-base'))
    const { b } = second()
    await vi.waitFor(
      () => {
        expect(b.getStatus()).toMatchObject({ status: 'opening', progress: { phase: 'base' } })
      },
      { timeout: 5000 },
    )
    b.skipBaseWait()
    await ready(b)
    const seed = await seedOfB(a.device)
    expect(seed, 'B seeded its own document').not.toBe(a.seed)
  }, 30_000)

  it('runs out at its limit', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '1500')
    await firstWithBase()
    renameSync(join(folder, '.aleph', 'document'), join(root, 'held-base'))
    const started = performance.now()
    const { b, statuses } = second()
    await ready(b)
    expect(baseHeard(statuses)).toBe(true)
    expect(performance.now() - started).toBeGreaterThanOrEqual(1400)
  }, 30_000)

  it('a computer whose document is seeded never waits', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '60000')
    const a = await firstWithBase()
    const first = second()
    await ready(first.b)
    expect(await seedOfB(a.device)).toBe(a.seed)
    first.b.close()
    // The base away again: a computer with no document of its own would wait for it.
    renameSync(join(folder, '.aleph', 'document'), join(root, 'held-base'))
    const { b, statuses } = second()
    await ready(b)
    expect(baseHeard(statuses)).toBe(false)
  }, 30_000)

  it('a computer that closed before its first base is no sign of one: the open goes on at once, and writes the files (#1435)', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '60000')
    const a = sessionOn(hostHere().host, [], [], join(root, 'app-a'))
    a.open(status())
    await ready(a)
    const ctx = a.getCtx()
    if (ctx === null) throw new Error('computer A has no workspace open')
    createBlock(ctx, 'Written on the first computer', null, HOME, positionAfterLast(ctx.db, HOME))
    a.flush()
    a.close()
    // The folder as a first open that quit before its base leaves it: no base, and no device file naming one.
    rmSync(join(folder, '.aleph', 'document'), { recursive: true, force: true })
    for (const file of globSync(join(folder, '.aleph', 'devices', '*', 'device.json'))) {
      const facts = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      delete facts.base
      writeFileSync(file, `${JSON.stringify(facts, null, 2)}\n`)
    }
    const { b, statuses } = second()
    await ready(b)
    expect(baseHeard(statuses), 'it waited for no base').toBe(false)
    await vi.waitFor(
      () => {
        expect(b.writesFiles()).toBe(true)
      },
      { timeout: 10_000 },
    )
  }, 30_000)

  it('a phone’s folder alone is no sign of a base', async () => {
    vi.stubEnv('ALEPH_BASE_WAIT_MS', '60000')
    const phone = join(folder, '.aleph', 'devices', 'phone-1')
    mkdirSync(phone, { recursive: true })
    writeFileSync(join(phone, 'device.json'), JSON.stringify({ name: 'A phone', kind: 'phone' }))
    const { b, statuses } = second()
    await ready(b)
    expect(baseHeard(statuses)).toBe(false)
  })
})

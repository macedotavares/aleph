// The efficiency audit's probe (docs/plans/efficiency-audit.md, EA1).
//
// Opens a copy of a workspace folder in the PACKAGED app, hidden, with the
// counters on (`ALEPH_AUDIT=1`), and measures gestures: each one resets the
// counters in the main process and the window, runs, waits until both have
// been quiet for a moment (a save, a second after the last write, is part
// of its gesture), and takes them, with each process's CPU time over the
// same span. The results go to `audit/results/<label>.json`, which
// `report.ts` reads.
//
// Never the workspace itself: the copy is a clone in a temporary folder, its
// app data beside it, and both go when the run ends.

import { constants, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import type { AuditMain, AuditRenderer } from '@aleph/shared'

/**
 * The packaged app: `AUDIT_APP`, or the one `pnpm package` builds. A build
 * kept apart (`electron-builder --config.directories.output=<dir>`) leaves
 * an Aleph in use alone.
 */
const APP = process.env['AUDIT_APP'] ?? resolve(import.meta.dirname, '../release/mac-arm64/Aleph.app/Contents/MacOS/Aleph')

/** How long both processes stay quiet before a gesture counts as done. */
export const QUIET_MS = 1500

/**
 * After a gesture that saved, the work a save sets off later: the phone's
 * snapshot once saves have paused for 10 s, the idle check and History's
 * commit after 30 s. A gesture that saved is followed by a wait this quiet,
 * measured as its own line, `<gesture>, after`, so the next gesture's
 * counts are its own.
 */
export const SETTLE_MS = 25_000
/** The scopes that mean a gesture saved: a write's save, or the phone's captures filed. */
const SAVES = ['org-save', 'captures']

export interface Measured {
  gesture: string
  /** How long driving the gesture took, ms, before the wait for quiet. */
  acted: number
  /** From the gesture's start until the last work it caused, ms. */
  busy: number
  main: AuditMain
  window: AuditRenderer
  /** CPU time each kind of process spent over the span, ms. */
  cpu: Record<string, number>
  /** The wait for quiet gave up. */
  timedOut?: boolean
  /** An open's path: `kept`, `recovered` or `rebuilt` (`last-open.json`). */
  path?: string
}

export interface Run {
  label: string
  source: string
  blocks: number
  started: string
  results: Measured[]
  /** The main process's own lines about opens, saves, reloads and History, as it printed them. */
  log: string[]
}

export interface Session {
  app: ElectronApplication
  page: Page
  /** The workspace copy's folder. */
  dir: string
  orgPath: string
  run: Run
  /** `settle` waits for the later work even when the gesture didn't save itself (a reload from the file). */
  measure(gesture: string, act: () => Promise<void>, opts?: { quiet?: number; max?: number; settle?: boolean }): Promise<Measured>
  /** Quit and launch again, the index kept, as a user's relaunch does. */
  relaunch(): Promise<void>
  close(): Promise<void>
}

/**
 * The workspace folder to copy: `AUDIT_WORKSPACE`, or showoff. Its real
 * path: `~/Documents/showoff` is a link to iCloud Drive since 2026-10-21, and
 * a copy of the link would be the workspace itself.
 */
export function sourceFolder(): string {
  return realpathSync(resolve((process.env['AUDIT_WORKSPACE'] ?? '~/Documents/showoff').replace(/^~/, homedir())))
}

/** The main process's lines a run keeps. */
const LOGGED = /^\[(startup|org|history|snapshot|captures|audit)\]/

async function launch(userData: string, log: string[]): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    executablePath: APP,
    args: [`--user-data-dir=${userData}`],
    env: { ...process.env, ALEPH_BACKGROUND: '1', ALEPH_AUDIT: '1' } as Record<string, string>,
    timeout: 600_000,
  })
  const keep = (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n')) if (LOGGED.test(line)) log.push(`${new Date().toISOString().slice(11, 23)} ${line}`)
  }
  app.process().stdout?.on('data', keep)
  app.process().stderr?.on('data', keep)
  const page = await app.firstWindow()
  await page.waitForSelector('.sidebar-item-label', { timeout: 600_000 })
  return { app, page }
}

type Cpu = Record<string, number>

async function cpuNow(app: ElectronApplication): Promise<Cpu> {
  return app.evaluate(({ app: a }) => {
    const out: Record<string, number> = {}
    for (const m of a.getAppMetrics()) {
      const kind = m.type === 'Utility' ? `Utility:${m.name ?? m.serviceName ?? '?'}` : m.type
      const seconds = (m.cpu as { cumulativeCPUUsage?: number }).cumulativeCPUUsage ?? 0
      out[kind] = (out[kind] ?? 0) + seconds * 1000
    }
    return out
  })
}

function cpuSpent(before: Cpu, after: Cpu): Cpu {
  const out: Cpu = {}
  for (const [kind, ms] of Object.entries(after)) out[kind] = Math.round(ms - (before[kind] ?? 0))
  return out
}

interface Handles {
  take(): unknown
  reset(): void
  quietFor(): number
}

const mainAudit = (app: ElectronApplication) => ({
  take: () => app.evaluate(() => (globalThis as unknown as { __alephAudit: Handles }).__alephAudit.take() as AuditMain),
  reset: () => app.evaluate(() => (globalThis as unknown as { __alephAudit: Handles }).__alephAudit.reset()),
  quietFor: () => app.evaluate(() => (globalThis as unknown as { __alephAudit: Handles }).__alephAudit.quietFor()),
})

const windowAudit = (page: Page) => ({
  take: () => page.evaluate(() => (window as unknown as { __alephAudit: Handles }).__alephAudit.take() as AuditRenderer),
  reset: () => page.evaluate(() => (window as unknown as { __alephAudit: Handles }).__alephAudit.reset()),
  quietFor: () => page.evaluate(() => (window as unknown as { __alephAudit: Handles }).__alephAudit.quietFor()),
})

/** One line a gesture, as it is measured. */
export function summary(m: Measured): string {
  const calls = Object.values(m.main.calls).reduce((n, c) => n + c.count, 0)
  const trips = Object.values(m.main.trips).reduce((n, c) => n + c.count, 0)
  const sql = m.main.sql.reduce((n, s) => n + s.count, 0)
  const sqlMs = m.main.sql.reduce((n, s) => n + s.ms, 0)
  const written = m.main.files.filter(f => f.op === 'write' || f.op === 'append')
  const bytes = written.reduce((n, f) => n + f.bytes, 0)
  const cpu = Object.entries(m.cpu)
    .filter(([, ms]) => ms > 0)
    .map(([k, ms]) => `${k.replace(/^Utility:/, '')} ${ms}`)
    .join(', ')
  return (
    `${m.gesture}${m.path === undefined ? '' : ` (${m.path})`}: ${Math.round(m.busy)} ms busy; ${calls} calls in ${trips} trips; ${sql} statements (${Math.round(sqlMs)} ms); ` +
    `${written.length} writes (${Math.round(bytes / 1024)} KB); ${m.window.commits.count} commits, ${m.window.commits.rendered} renders; ` +
    `${m.window.bumps['*'] ?? 0} global bumps; long tasks ${Math.round(m.window.longTasks.ms)} ms; cpu ms: ${cpu}` +
    (m.timedOut === true ? ' (gave up waiting for quiet)' : '')
  )
}

/**
 * Copy `source` (a workspace folder), open it, and measure the open: the
 * index built from the file, History from the folder's bundle if it has one.
 */
export async function openSession(label: string, source = sourceFolder()): Promise<Session> {
  const root = mkdtempSync(join(tmpdir(), 'aleph-audit-'))
  const dir = join(root, 'workspace')
  // Every link inside followed too: the copy holds files, never a way back to the workspace.
  cpSync(realpathSync(source), dir, { recursive: true, dereference: true, mode: constants.COPYFILE_FICLONE })
  const orgName = readdirSync(dir).find(f => f.endsWith('.org'))
  if (orgName === undefined) throw new Error(`no .org file in ${source}`)
  const userData = join(root, 'userdata')
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ workspaceDir: dir }))

  const blocks = readFileSync(join(dir, orgName), 'utf8').split('\n:ID: ').length - 1
  const run: Run = { label, source, blocks, started: new Date().toISOString(), results: [], log: [] }
  const started = Date.now()
  let { app, page } = await launch(userData, run.log)

  /**
   * Wait until neither process has worked for `quiet` ms, counted from the
   * gesture's end at the earliest: work it sets off a moment later (a folder
   * watch firing) is still its own. `busy` runs from `since` to its last work.
   */
  const waitQuiet = async (quiet: number, max: number, since: number): Promise<{ busy: number; timedOut: boolean }> => {
    const acted = Date.now()
    const deadline = acted + max
    for (;;) {
      const [m, w] = await Promise.all([mainAudit(app).quietFor(), windowAudit(page).quietFor()])
      const now = Date.now()
      const last = now - Math.min(m, w)
      if (now - Math.max(last, acted) >= quiet) return { busy: Math.max(0, last - since), timedOut: false }
      if (now > deadline) return { busy: now - since, timedOut: true }
      await new Promise(r => setTimeout(r, 100))
    }
  }

  const session: Session = {
    get app() {
      return app
    },
    get page() {
      return page
    },
    dir,
    orgPath: join(dir, orgName),
    run,
    async measure(gesture, act, opts = {}) {
      await Promise.all([mainAudit(app).reset(), windowAudit(page).reset()])
      const before = await cpuNow(app)
      const start = Date.now()
      await act()
      const acted = Date.now() - start
      const { busy, timedOut } = await waitQuiet(opts.quiet ?? QUIET_MS, opts.max ?? 60_000, start)
      const [main, win, after] = await Promise.all([mainAudit(app).take(), windowAudit(page).take(), cpuNow(app)])
      const m: Measured = { gesture, acted, busy, main, window: win, cpu: cpuSpent(before, after), ...(timedOut ? { timedOut } : {}) }
      run.results.push(m)
      console.log(summary(m))
      if (opts.settle === true || SAVES.some(scope => scope in main.scopes)) await settle(`${gesture}, after`, after)
      return m
    },
    async relaunch() {
      await app.close()
      const relaunched = Date.now()
      const next = await launch(userData, run.log)
      app = next.app
      page = next.page
      await measureOpen('open, index kept', relaunched)
    },
    async close() {
      await app.close().catch(() => {})
      rmSync(root, { recursive: true, force: true })
    },
  }

  /** How the last open went, as the app wrote it down. */
  function lastOpen(): string | undefined {
    const root = join(userData, 'workspaces')
    for (const key of readdirSync(root)) {
      try {
        return (JSON.parse(readFileSync(join(root, key, 'last-open.json'), 'utf8')) as { path: string }).path
      } catch {
        // Another folder.
      }
    }
    return undefined
  }

  /** The work a gesture set off for later, until it has been quiet for `SETTLE_MS`. */
  async function settle(gesture: string, cpuBefore: Cpu): Promise<void> {
    const start = Date.now()
    const { busy, timedOut } = await waitQuiet(SETTLE_MS, 300_000, start)
    const [main, win, cpu] = await Promise.all([mainAudit(app).take(), windowAudit(page).take(), cpuNow(app)])
    const m: Measured = { gesture, acted: 0, busy, main, window: win, cpu: cpuSpent(cpuBefore, cpu), ...(timedOut ? { timedOut } : {}) }
    run.results.push(m)
    console.log(summary(m))
  }

  /** The semantic index's first build, which a workspace in use has behind it. */
  async function indexed(): Promise<void> {
    const deadline = Date.now() + 30 * 60_000
    while (Date.now() < deadline) {
      const status = await page.evaluate(() =>
        (window as unknown as { aleph: { invoke<T>(channel: string): Promise<T> } }).aleph.invoke<{ indexed: number; total: number; indexing: boolean; error: string | null }>('semantic_status'),
      )
      if (status.error !== null || (status.total > 0 && status.indexed >= status.total && !status.indexing)) return
      await new Promise(r => setTimeout(r, 2000))
    }
  }

  /**
   * An open: everything since the process started, until quiet, its CPU
   * since the start too. Then what it set off, the semantic index's build
   * included, as `<gesture>, after`.
   */
  async function measureOpen(gesture: string, since: number): Promise<void> {
    const { busy, timedOut } = await waitQuiet(QUIET_MS * 2, 600_000, since)
    const [main, win, cpu] = await Promise.all([mainAudit(app).take(), windowAudit(page).take(), cpuNow(app)])
    const open: Measured = { gesture, acted: 0, busy, main, window: win, cpu: cpuSpent({}, cpu), path: lastOpen(), ...(timedOut ? { timedOut } : {}) }
    run.results.push(open)
    console.log(summary(open))
    await indexed()
    await settle(`${gesture}, after`, cpu)
  }

  await measureOpen('open, index built', started)
  return session
}

/** Write the run's results where `report.ts` reads them. */
export function saveRun(run: Run): string {
  const dir = resolve(import.meta.dirname, 'results')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${run.label}.json`)
  writeFileSync(file, JSON.stringify(run, null, 1))
  return file
}

// The efficiency audit's probe (docs/plans/efficiency-audit.md, EA1).
//
// Opens a copy of a workspace folder in the PACKAGED app, hidden, with the
// counters on (`ALEPH_AUDIT=1`), and measures gestures: each one resets the
// counters in the main process and the window, runs, waits until both have
// been quiet for a moment (a save, a second after the last write, is part
// of its gesture), and takes them, with each process's CPU time over the
// same span, its memory at the end, and the felt time: from the input to
// the last change the window showed. The results go to
// `audit/results/<label>.json`, which `report.ts` reads.
//
// Never the workspace itself: the copy is a clone in a temporary folder, its
// app data beside it, and both go when the run ends.

import { constants, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { HOME_FILE, joinFolder, namedByLayout } from '@aleph/org'
import { listOrgFiles, readOrgTexts } from '../electron/main/workspace-folder.js'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, type CDPSession, type ElectronApplication, type Page } from 'playwright'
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

/** Memory at a gesture's end, MB. */
export interface Memory {
  /** Each kind of process's resident memory. */
  resident: Record<string, number>
  /** The JS heap in use: the main process's and the window's. */
  heap: { main: number; window: number }
}

/** A function the window ran, by its own time over the gesture (`profile`). */
export interface Ran {
  fn: string
  /** Its file, line and column. */
  at: string
  ms: number
}

export interface Measured {
  gesture: string
  /** How long driving the gesture took, ms, before the wait for quiet. */
  acted: number
  /** From the gesture's start until the last work it caused, ms. The felt time is `window.felt`. */
  busy: number
  main: AuditMain
  window: AuditRenderer
  /** CPU time each kind of process spent over the span, ms. */
  cpu: Record<string, number>
  memory?: Memory
  /** What ran in the window, by function: a gesture measured with `profile`. */
  profile?: Ran[]
  /** The animations running at its end, with `profile`: what keeps the GPU process drawing. */
  animations?: Array<{ name: string; target: string; iterations: number | null }>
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
  /** The one text a load of the workspace reads: its org files joined (EA12a). */
  text(): string
  /** The org file, its full path, that holds `id`'s heading. */
  fileOf(id: string): string
  run: Run
  /**
   * `settle` waits for the later work even when the gesture didn't save
   * itself (a reload from the file); `profile` takes the window's CPU
   * profile over the gesture, and the animations running at its end.
   */
  measure(gesture: string, act: () => Promise<void>, opts?: { quiet?: number; max?: number; settle?: boolean; profile?: boolean }): Promise<Measured>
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
  const now = () => new Date().toISOString().slice(11, 23)
  // The app's own lines are kept with the run, and printed as they come, so
  // a run that dies says where.
  const keep = (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n')) {
      if (!LOGGED.test(line)) continue
      log.push(`${now()} ${line}`)
      console.log(`${now()} ${line}`)
    }
  }
  app.process().stdout?.on('data', keep)
  app.process().stderr?.on('data', keep)
  app.process().on('exit', (code, signal) => console.log(`${now()} [probe] the app exited (${code ?? signal})`))
  const page = await app.firstWindow()
  page.on('crash', () => console.log(`${now()} [probe] the window crashed`))
  page.on('close', () => console.log(`${now()} [probe] the window closed`))
  await page.waitForSelector('.sidebar-item-label', { timeout: 600_000 })
  return { app, page }
}

type Cpu = Record<string, number>

/** Each kind of process's CPU time so far, ms, and its resident memory now, MB. */
async function metricsNow(app: ElectronApplication): Promise<{ cpu: Cpu; resident: Record<string, number> }> {
  return app.evaluate(({ app: a }) => {
    const cpu: Record<string, number> = {}
    const resident: Record<string, number> = {}
    for (const m of a.getAppMetrics()) {
      const kind = m.type === 'Utility' ? `Utility:${m.name ?? m.serviceName ?? '?'}` : m.type
      const seconds = (m.cpu as { cumulativeCPUUsage?: number }).cumulativeCPUUsage ?? 0
      cpu[kind] = (cpu[kind] ?? 0) + seconds * 1000
      resident[kind] = (resident[kind] ?? 0) + m.memory.workingSetSize / 1024
    }
    return { cpu, resident }
  })
}

const cpuNow = async (app: ElectronApplication): Promise<Cpu> => (await metricsNow(app)).cpu

const mb = (n: number) => Math.round(n * 10) / 10

/** Memory at the end of a gesture: what each process holds, and the two JS heaps. */
async function memoryNow(app: ElectronApplication, cdp: CDPSession): Promise<Memory> {
  const [{ resident }, main, win] = await Promise.all([
    metricsNow(app),
    app.evaluate(() => process.memoryUsage().heapUsed),
    cdp.send('Runtime.getHeapUsage'),
  ])
  return {
    resident: Object.fromEntries(Object.entries(resident).map(([k, v]) => [k, mb(v)])),
    heap: { main: mb(main / 1_048_576), window: mb(win.usedSize / 1_048_576) },
  }
}

/** What `topSelf` reads of a CPU profile (CDP's `Profiler.Profile`). */
interface CpuProfile {
  nodes: Array<{ id: number; callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number } }>
  samples?: number[]
  timeDeltas?: number[]
}

/** The functions with the most time of their own in `profile`. */
function topSelf(profile: CpuProfile, n: number): Ran[] {
  const self = new Map<number, number>()
  const samples = profile.samples ?? []
  const deltas = profile.timeDeltas ?? []
  for (let i = 0; i < samples.length; i++) self.set(samples[i]!, (self.get(samples[i]!) ?? 0) + (deltas[i] ?? 0) / 1000)
  const byFn = new Map<string, Ran>()
  for (const node of profile.nodes) {
    const ms = self.get(node.id) ?? 0
    if (ms === 0) continue
    const f = node.callFrame
    const at = f.url === '' ? '' : `${f.url.replace(/^.*\//, '')}:${f.lineNumber + 1}:${f.columnNumber + 1}`
    const key = `${f.functionName}@${at}`
    const ran = byFn.get(key) ?? { fn: f.functionName || '(anonymous)', at, ms: 0 }
    ran.ms += ms
    byFn.set(key, ran)
  }
  return [...byFn.values()].sort((a, b) => b.ms - a.ms).slice(0, n).map(r => ({ ...r, ms: Math.round(r.ms) }))
}

/** The animations running in the window now, and what each moves. */
function runningAnimations(page: Page): Promise<NonNullable<Measured['animations']>> {
  return page.evaluate(() =>
    document.getAnimations().filter(a => a.playState === 'running').map(a => {
      const target = (a.effect as KeyframeEffect | null)?.target ?? null
      const iterations = a.effect?.getComputedTiming().iterations ?? null
      return {
        name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? a.id,
        target: target === null ? '' : `${target.tagName.toLowerCase()}${[...target.classList].map(c => `.${c}`).join('')}`,
        iterations: iterations === Infinity ? null : iterations,
      }
    }),
  )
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
  const resident = Object.values(m.memory?.resident ?? {}).reduce((n, v) => n + v, 0)
  return (
    `${m.gesture}${m.path === undefined ? '' : ` (${m.path})`}: ${Math.round(m.window.felt)} ms felt, ${Math.round(m.busy)} ms busy` +
    (m.window.firstCommit === null || m.window.firstCommit === undefined
      ? '; '
      : ` (commits ${Math.round(m.window.firstCommit)} to ${Math.round(m.window.lastCommit ?? m.window.firstCommit)} ms` +
        (m.window.input === null || m.window.input === undefined ? '' : `, the first ${Math.round(m.window.firstCommit - m.window.input)} ms after its key`) +
        '); ') +
    `${calls} calls in ${trips} trips; ${sql} statements (${Math.round(sqlMs)} ms); ` +
    `${written.length} writes (${Math.round(bytes / 1024)} KB); ${m.window.commits.count} commits, ${m.window.commits.rendered} renders; ` +
    `${m.window.bumps['*'] ?? 0} global bumps; long tasks ${Math.round(m.window.longTasks.ms)} ms; cpu ms: ${cpu}; ` +
    `${Math.round(resident)} MB resident, heaps ${m.memory?.heap.main ?? '?'} and ${m.memory?.heap.window ?? '?'} MB` +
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
  if (!existsSync(join(dir, HOME_FILE))) throw new Error(`no ${HOME_FILE} in ${source}: not a workspace folder`)
  const files = () => readOrgTexts(dir, [...listOrgFiles(dir).keys()].filter(namedByLayout))
  const userData = join(root, 'userdata')
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'config.json'), JSON.stringify({ workspaceDir: dir }))

  const blocks = [...files().values()].reduce((n, text) => n + text.split('\n:ID: ').length - 1, 0)
  const run: Run = { label, source, blocks, started: new Date().toISOString(), results: [], log: [] }
  const started = Date.now()
  let { app, page } = await launch(userData, run.log)
  let cdp = await page.context().newCDPSession(page)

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
    text: () => joinFolder(files()).text,
    fileOf: (id: string) => {
      const found = [...files()].find(([, text]) => text.includes(`:ID: ${id}\n`))
      if (found === undefined) throw new Error(`no file holds ${id}`)
      return join(dir, found[0])
    },
    run,
    async measure(gesture, act, opts = {}) {
      if (opts.profile === true) {
        await cdp.send('Profiler.enable')
        await cdp.send('Profiler.setSamplingInterval', { interval: 1000 })
        await cdp.send('Profiler.start')
      }
      await Promise.all([mainAudit(app).reset(), windowAudit(page).reset()])
      const before = await cpuNow(app)
      const start = Date.now()
      await act()
      const acted = Date.now() - start
      const { busy, timedOut } = await waitQuiet(opts.quiet ?? QUIET_MS, opts.max ?? 60_000, start)
      const [main, win, after, memory] = await Promise.all([mainAudit(app).take(), windowAudit(page).take(), cpuNow(app), memoryNow(app, cdp)])
      const m: Measured = { gesture, acted, busy, main, window: win, cpu: cpuSpent(before, after), memory, ...(timedOut ? { timedOut } : {}) }
      if (opts.profile === true) {
        const { profile } = (await cdp.send('Profiler.stop')) as unknown as { profile: CpuProfile }
        await cdp.send('Profiler.disable')
        m.profile = topSelf(profile, 15)
        m.animations = await runningAnimations(page)
      }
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
      cdp = await page.context().newCDPSession(page)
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
    const [main, win, cpu, memory] = await Promise.all([mainAudit(app).take(), windowAudit(page).take(), cpuNow(app), memoryNow(app, cdp)])
    const m: Measured = { gesture, acted: 0, busy, main, window: win, cpu: cpuSpent(cpuBefore, cpu), memory, ...(timedOut ? { timedOut } : {}) }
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
    const [main, win, cpu, memory] = await Promise.all([mainAudit(app).take(), windowAudit(page).take(), cpuNow(app), memoryNow(app, cdp)])
    const open: Measured = { gesture, acted: 0, busy, main, window: win, cpu: cpuSpent({}, cpu), memory, path: lastOpen(), ...(timedOut ? { timedOut } : {}) }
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

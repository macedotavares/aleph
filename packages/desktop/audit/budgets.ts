#!/usr/bin/env -S npx tsx
// The budgets (EA15c, docs/plans/ea15-the-budgets.md): the efficiency
// catalogue (`gestures.spec.ts`) run on two workspaces, every gesture held
// to its ceilings in `budgets.json` (`budget-check.ts`). By hand, before a
// release, on the Mac; nothing in the build or a deploy runs it.
//
//   pnpm test:budgets --workspaces [--from <folder>] [--again]
//                                   makes the two workspaces, once on a Mac
//   AUDIT_APP=<build> pnpm test:budgets           runs both, checks them
//   AUDIT_APP=<build> pnpm test:budgets --set     runs both, writes the ceilings
//   pnpm test:budgets --read [--set]              checks the last two runs again
//   … --set --only <gesture> [--only <gesture>]   writes those gestures' ceilings alone
//
// The workspaces live in `~/.aleph-budgets` (`BUDGET_WORKSPACES` names
// another folder): evalspace copied without what one computer keeps for
// itself, and that copy grown to about 28,000 blocks. They hold your notes:
// never in the repository, never in iCloud.
//
// Exit 0: every gesture inside its budget. 1: one or more past it. 2: the
// runs could not be made or read.

import { spawnSync } from 'node:child_process'
import { constants, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { freemem, homedir, loadavg } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { HOME_FILE, namedByLayout } from '@aleph/org'
import { listWholeFolder, readOrgTexts } from '../electron/main/workspace-folder.js'
import { modelIn } from './model.js'
import {
  budgetsFrom,
  budgetsOnly,
  check,
  COUNTS,
  countsOf,
  HEAPS,
  highestLive,
  projected,
  SIZES,
  TARGET_MS,
  timesOf,
  type Budgets,
  type RunOf,
  type Size,
} from './budget-check.js'
import { present } from '@aleph/shared'

const DESKTOP = resolve(import.meta.dirname, '..')
const RESULTS = join(import.meta.dirname, 'results')
const FILE = join(import.meta.dirname, 'budgets.json')
/** Where `pnpm package` builds the Aleph you use: never measured from. */
const RELEASE = join(DESKTOP, 'release')
const LABEL: Record<Size, string> = { small: 'budget-small', grown: 'budget-grown' }
const WORKSPACES = resolve((process.env['BUDGET_WORKSPACES'] ?? '~/.aleph-budgets').replace(/^~/, homedir()))
const dirOf = (size: Size) => join(WORKSPACES, size)

/**
 * What the small workspace leaves out of the copy (decision 3): one
 * computer's own state (History, devices, the document), the phone's
 * snapshot and captures, and the attachments.
 */
const LEFT_OUT = ['.aleph/history', '.aleph/devices', '.aleph/document', '.aleph/snapshot.json', 'assets', 'captures']
/** The blocks the grown workspace is grown to (decision 3). */
const GROWN_BLOCKS = 25_000

function stop(message: string): never {
  console.error(message)
  process.exit(2)
}

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(`--${name}`)
function valueOf(name: string): string | undefined {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? undefined : args[i + 1]
}
const KNOWN = new Set(['--workspaces', '--from', '--again', '--read', '--set', '--only'])
/**
 * `--only <gesture>`, once a gesture: `--set` writes those alone and leaves
 * every other entry as it is. A gesture's name can hold a comma, so each
 * takes a flag of its own.
 */
const only: string[] = []
for (let i = 0; i < args.length; i++) {
  if (!KNOWN.has(present(args[i]))) stop(`usage: pnpm test:budgets [--workspaces [--from <folder>] [--again]] [--read] [--set [--only <gesture>]…]; "${String(args[i])}" is none of them`)
  if (args[i] === '--only') {
    const name = args[i + 1]
    if (name === undefined || name.startsWith('--')) stop('--only names a gesture: --only "type a formula"')
    only.push(name)
  }
  if (args[i] === '--from' || args[i] === '--only') i++
}
if (only.length > 0 && !args.includes('--set')) stop('--only goes with --set: it names the gestures --set writes')

/** A folder's blocks, as the probe counts them: an `:ID:` line a block. */
function blocksIn(dir: string): number {
  const texts = readOrgTexts(dir, [...listWholeFolder(dir).keys()].filter(namedByLayout))
  return [...texts.values()].reduce((n, text) => n + text.split('\n:ID: ').length - 1, 0)
}

const made = (dir: string) => existsSync(dir) && readdirSync(dir).length > 0

/** The two workspaces, made once and kept as made (decisions 2 and 3). */
function makeWorkspaces(): void {
  const given = valueOf('from') ?? process.env['ALEPH_WORKSPACE']
  if (!given) stop('name the workspace to copy: --from <folder>, or set ALEPH_WORKSPACE')
  const from = resolve(given.replace(/^~/, homedir()))
  if (!existsSync(join(from, HOME_FILE))) stop(`no ${HOME_FILE} in ${from}: not a workspace folder`)
  // Its real path: the folder may be a link (iCloud Drive's), and a copy of the link would be the workspace itself.
  const source = realpathSync(from)
  const small = dirOf('small')
  const grown = dirOf('grown')
  if (made(small) || made(grown)) {
    if (!flag('again')) stop(`the workspaces are made (${WORKSPACES}): --again makes both anew, and every ceiling is set again with them`)
    rmSync(small, { recursive: true, force: true })
    rmSync(grown, { recursive: true, force: true })
  }
  mkdirSync(WORKSPACES, { recursive: true })
  cpSync(source, small, {
    recursive: true,
    dereference: true,
    mode: constants.COPYFILE_FICLONE,
    filter: path => {
      const rel = relative(source, path)
      return !LEFT_OUT.some(out => rel === out || rel.startsWith(`${out}${sep}`))
    },
  })
  const grow = spawnSync('pnpm', ['grow-workspace', '--from', small, '--blocks', String(GROWN_BLOCKS), '--out', grown], { cwd: DESKTOP, stdio: 'inherit' })
  if (grow.status !== 0) stop(`pnpm grow-workspace stopped (exit ${String(grow.status ?? grow.signal)}); ${grown} is left as it stopped`)
  console.log(`made ${small} (${blocksIn(small).toLocaleString('en')} blocks) and ${grown} (${blocksIn(grown).toLocaleString('en')} blocks)`)
}

/** The build to measure (decision 14): outside `release/`, its model moved out of the bundle. */
function appToRun(): string {
  const app = process.env['AUDIT_APP']
  if (app === undefined || !existsSync(app) || !statSync(app).isFile()) {
    stop(`AUDIT_APP names no build (${app ?? 'unset'}): build into your scratchpad as docs/testing.md says, and name its Contents/MacOS/Aleph`)
  }
  const real = realpathSync(app)
  const release = existsSync(RELEASE) ? realpathSync(RELEASE) : RELEASE
  if (real === release || real.startsWith(`${release}${sep}`)) stop(`AUDIT_APP names a build in ${RELEASE}, where your Aleph runs from: build into your scratchpad`)
  const models = modelIn(app)
  if (models !== null) stop(`AUDIT_APP's build holds the model (${models}): move it out of the bundle, so search by meaning stays off`)
  return app
}

/** Free memory plus inactive, GB: what the Mac can hand the app's processes. */
function freeGb(): number {
  const vm = spawnSync('vm_stat', { encoding: 'utf8' })
  if (vm.status === 0) {
    const page = Number(/page size of (\d+) bytes/.exec(vm.stdout)?.[1] ?? 16384)
    const pages = (name: string) => Number(new RegExp(`Pages ${name}:\\s+(\\d+)`).exec(vm.stdout)?.[1] ?? 0)
    return ((pages('free') + pages('inactive')) * page) / 2 ** 30
  }
  return freemem() / 2 ** 30
}

/** The catalogue on one workspace, its results under `budget-<size>`. */
function runCatalogue(size: Size, app: string): void {
  const dir = dirOf(size)
  const load = loadavg().map(n => n.toFixed(1)).join(', ')
  console.log(`[budgets] the ${size} workspace, ${dir}: load ${load}, ${freeGb().toFixed(1)} GB free plus inactive, ${new Date().toISOString()}`)
  const env: Record<string, string | undefined> = {
    ...process.env,
    AUDIT_APP: app,
    AUDIT_WORKSPACE: dir,
    AUDIT_LABEL: LABEL[size],
    AUDIT_SPEC: 'gestures.spec.ts',
    AUDIT_INDEX_MINUTES: '0',
    AUDIT_PEER: '0',
  }
  delete env['ELECTRON_RUN_AS_NODE']
  const started = Date.now()
  const ran = spawnSync(join(DESKTOP, 'node_modules', '.bin', 'playwright'), ['test', '--config', 'audit/playwright.config.ts'], { cwd: DESKTOP, env, stdio: 'inherit' })
  const saved = join(RESULTS, `${LABEL[size]}.json`)
  const fresh = existsSync(saved) && statSync(saved).mtimeMs >= started
  if (ran.status !== 0 || !fresh) stop(`the catalogue stopped on the ${size} workspace (exit ${String(ran.status ?? ran.signal)}${fresh ? '' : ', no run saved'})`)
}

function readRun(size: Size): RunOf {
  const path = join(RESULTS, `${LABEL[size]}.json`)
  if (!existsSync(path)) stop(`no run at ${path}: run the budgets with AUDIT_APP set`)
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as RunOf
  } catch (error) {
    stop(`the run at ${path} can't be read: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function readBudgets(): Budgets | null {
  if (!existsSync(FILE)) return null
  try {
    return JSON.parse(readFileSync(FILE, 'utf8')) as Budgets
  } catch (error) {
    stop(`${FILE} can't be read: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length))
const left = (s: string, n: number) => (s.length >= n ? s : ' '.repeat(n - s.length) + s)
const mb = (n: number) => String(Math.round(n * 10) / 10)
const time = (n: number | null) => (n === null ? '–' : `${Math.round(n)}${n > TARGET_MS ? '!' : ''}`)

/** Every gesture at both sizes (decision 16): its six counts, its times (`!` past the line) and its live heaps. */
function printTable(runs: Record<Size, RunOf>): void {
  const head = ['gesture', 'size', ...COUNTS, 'answer', 'hold', 'felt', 'live MB']
  const widths = [48, 6, 6, 6, 8, 6, 10, 8, 7, 6, 7, 12]
  const line = (cells: string[]) => cells.map((c, i) => (i < 2 ? pad(c, present(widths[i])) : left(c, present(widths[i])))).join(' ')
  console.log(line(head))
  const gestures = [...new Set([...runs.small.results, ...runs.grown.results].map(m => m.gesture))]
  for (const g of gestures) {
    for (const size of SIZES) {
      const m = runs[size].results.find(r => r.gesture === g)
      if (m === undefined) {
        console.log(line([size === 'small' ? g : '', size, ...COUNTS.map(() => '–'), '–', '–', '–', '–']))
        continue
      }
      const c = countsOf(m)
      const t = timesOf(m)
      const live = m.memory?.live === undefined ? '–' : `${mb(m.memory.live.main)}/${mb(m.memory.live.window)}`
      console.log(line([size === 'small' ? g : '', size, ...COUNTS.map(k => String(c[k])), time(t.answer), time(t.hold), String(Math.round(t.felt)), live]))
    }
  }
}

/** Each process's highest live heap at both sizes, and the line carried to a million (decision 11). */
function printMemory(runs: Record<Size, RunOf>, budgets: Budgets): void {
  for (const heap of HEAPS) {
    const s = highestLive(runs.small, heap)
    const g = highestLive(runs.grown, heap)
    if (s === null || g === null) {
      console.log(`memory, the ${heap} process: no live heap read`)
      continue
    }
    const carried = projected({ blocks: runs.small.blocks, mb: s.mb }, { blocks: runs.grown.blocks, mb: g.mb })
    console.log(
      `memory, the ${heap} process: ${mb(s.mb)} MB at ${runs.small.blocks.toLocaleString('en')} blocks (${s.gesture}), ` +
        `${mb(g.mb)} MB at ${runs.grown.blocks.toLocaleString('en')} (${g.gesture}); carried to a million, ${Math.round(carried)} MB of ${budgets.memory.million}`,
    )
  }
}

function main(): void {
  if (flag('workspaces')) {
    makeWorkspaces()
    process.exit(0)
  }
  if (!flag('read')) {
    const app = appToRun()
    for (const size of SIZES) if (!existsSync(join(dirOf(size), HOME_FILE))) stop(`no workspace at ${dirOf(size)}: make them with pnpm test:budgets --workspaces`)
    for (const size of SIZES) runCatalogue(size, app)
  }
  const runs: Record<Size, RunOf> = { small: readRun('small'), grown: readRun('grown') }
  let budgets = readBudgets()
  if (flag('set') && only.length > 0) {
    if (budgets === null) stop(`no budgets at ${FILE}: --only writes into the file --set made`)
    try {
      budgets = budgetsOnly(runs.small, runs.grown, budgets, only)
    } catch (error) {
      stop(`--only: ${error instanceof Error ? error.message : String(error)}`)
    }
    writeFileSync(FILE, `${JSON.stringify(budgets, null, 2)}\n`)
  } else if (flag('set')) {
    budgets = budgetsFrom(runs.small, runs.grown, budgets ?? undefined)
    writeFileSync(FILE, `${JSON.stringify(budgets, null, 2)}\n`)
  } else if (budgets === null) {
    stop(`no budgets at ${FILE}: write them from the runs with --set`)
  }
  console.log(`\n${runs.small.label}: ${runs.small.blocks.toLocaleString('en')} blocks, ${runs.small.started}; ${runs.grown.label}: ${runs.grown.blocks.toLocaleString('en')} blocks, ${runs.grown.started}\n`)
  printTable(runs)
  console.log('')
  printMemory(runs, budgets)
  const { failures, notes } = check(budgets, runs.small, runs.grown)
  if (notes.length > 0) console.log(`\nNotes:\n${notes.map(n => `  ${n}`).join('\n')}`)
  if (flag('set')) console.log(`\nwrote ${FILE}`)
  if (failures.length > 0) {
    console.log(`\nFailed, ${failures.length}:\n${failures.map(f => `  [${f.rule}] ${f.gesture === undefined ? '' : `${f.gesture}: `}${f.message}`).join('\n')}`)
    process.exit(1)
  }
  console.log('\nEvery gesture inside its budget.')
  process.exit(0)
}

try {
  main()
} catch (error) {
  stop(`the budgets stopped: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
}

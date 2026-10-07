#!/usr/bin/env -S npx tsx
// Print the walk log (TR2, docs/plans/trails.md): the last days' events from
// a workspace's walks.db, day by day, with each node's title from its index.
// Read-only, so it runs beside the app. With `--walks`, the walks TR3's
// rules read out of it (`electron/main/services/walk-rules.ts`, the same
// code the app runs), and with `--rules`, what other numbers would change.
//
//   pnpm walks                        today, the open workspace
//   pnpm walks --days 3               the last three days
//   pnpm walks --only view,action
//   pnpm walks --json                 one event a line, as stored
//   pnpm walks --walks                the walks under the rules
//   pnpm walks --walks --rules r.json the walks under other numbers, where they differ
//   pnpm walks --workspace ~/Documents/showoff
//   pnpm walks --data <app data folder>
//
// A rules file holds the numbers or lists to change, as `WalkRules` names
// them: `{ "dwellMs": 10000, "stopsBefore": 2 }`.
//
// The app data folder is the packaged app's (and `pnpm dev`'s) by default.
// Uses Node's own SQLite (`node:sqlite`): better-sqlite3 here is built for
// Electron. Run by tsx, to share the rules' TypeScript.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { readWalkFacts, type SqlReader } from '../electron/main/services/walk-facts.js'
import {
  WALK_RULES,
  compressWalk,
  onTheDay,
  splitWalks,
  walkEnds,
  withRules,
  type CompressedWalk,
  type LoggedEvent,
  type WalkRules,
} from '../electron/main/services/walk-rules.js'

const args = process.argv.slice(2)
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const flag = (name: string) => args.includes(`--${name}`)

const dataDir = resolve(opt('data') ?? join(homedir(), 'Library', 'Application Support', 'Aleph'))
const days = Number(opt('days') ?? 1)
const only = opt('only')?.split(',')

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function workspaceDir(): string {
  const given = opt('workspace')
  if (given !== undefined) return resolve(given.replace(/^~/, homedir()))
  const config = join(dataDir, 'config.json')
  if (!existsSync(config)) fail(`No config.json in ${dataDir}; pass --workspace.`)
  const dir = (JSON.parse(readFileSync(config, 'utf8')) as { workspaceDir?: unknown }).workspaceDir
  if (typeof dir !== 'string') fail(`${config} names no workspace; pass --workspace.`)
  return dir
}

// As `workspace-index.ts` keys it: the canonical folder path, hashed.
function indexFolder(dir: string): string {
  let canonical = resolve(dir)
  try {
    canonical = realpathSync.native(canonical)
  } catch {
    // A folder that's gone keys by its path, as the app does.
  }
  const key = createHash('sha256').update(canonical).digest('hex').slice(0, 16)
  return join(dataDir, 'workspaces', key)
}

const folder = indexFolder(workspaceDir())
const walksPath = join(folder, 'walks.db')
if (!existsSync(walksPath)) fail(`No walk log at ${walksPath}.`)
const walks = new DatabaseSync(walksPath, { readOnly: true })
const indexPath = join(folder, 'index.db')
const index = existsSync(indexPath) ? new DatabaseSync(indexPath, { readOnly: true }) : null

const start = new Date()
start.setHours(0, 0, 0, 0)
start.setDate(start.getDate() - (days - 1))
const logged = (walks
  .prepare('SELECT id, at, kind, block, page, detail FROM walk_events WHERE at >= ? ORDER BY at, id')
  .all(start.getTime()) as unknown as Array<Omit<LoggedEvent, 'detail'> & { detail: string | null }>)
  .map((e): LoggedEvent => ({ ...e, detail: e.detail === null ? null : (JSON.parse(e.detail) as Record<string, unknown>) }))
const events = logged.filter((e) => only === undefined || only.includes(e.kind))

if (flag('json')) {
  for (const e of events) console.log(JSON.stringify(e))
  process.exit(0)
}

/** The detail keys that name a node (`walk-channels.ts`). */
const NODE_KEYS = new Set(['to', 'ref', 'property'])

const titleOf = index?.prepare('SELECT content FROM blocks WHERE id = ?')
const titles = new Map<string, string>()
function title(id: unknown): string {
  if (typeof id !== 'string') return ''
  if (!titles.has(id)) {
    const row = titleOf?.get(id) as { content: string } | undefined
    const text = row === undefined
      ? `(${id.slice(0, 8)}, gone)`
      : row.content.replace(/\[\[[^\]]*\]\[([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]]*)\]\]/g, '$1').trim() || '(untitled)'
    titles.set(id, text.length > 60 ? `${text.slice(0, 59)}…` : text)
  }
  return titles.get(id)!
}

const pad = (n: number) => String(n).padStart(2, '0')
const clock = (at: number) => {
  const d = new Date(at)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
const span = (ms: number) =>
  ms < 1000 ? `${ms} ms`
  : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s`
  : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`

function describe(e: LoggedEvent): string {
  const d = (e.detail ?? {}) as Record<string, any>
  switch (e.kind) {
    case 'view': {
      const path = Array.isArray(d.stack) ? (d.stack as string[]).slice(d.pathFrom ?? 0).map(title).join(' › ') : ''
      return `${title(e.block) || d.section || '?'}  via ${d.via}${path ? `  (${path})` : ''}`
    }
    case 'row':
      return `${title(e.block)}${d.title ? ' (title)' : ''}  ${span(d.ms)}`
    case 'peek':
      return `${d.open ? 'open' : 'close'} ${title(e.block)}`
    case 'action': {
      const repeat = typeof d.n === 'number' ? `  ×${d.n} to ${clock(d.last)}` : ''
      const made = Array.isArray(d.made) ? `  made ${(d.made as string[]).map(title).join(', ')}` : ''
      // Nodes by title; a value's or a field row's id is no node, so it shows short.
      const rest = Object.entries(d)
        .filter(([k]) => !['channel', 'n', 'last', 'made', 'parent'].includes(k))
        .map(([k, v]) => `${k}=${
          typeof v === 'string' && NODE_KEYS.has(k) ? title(v)
          : typeof v === 'string' && v.length === 36 ? v.slice(0, 8)
          : JSON.stringify(v)
        }`)
        .join(' ')
      return `${d.channel}  ${title(e.block)}${made}${repeat}${rest ? `  ${rest}` : ''}`
    }
    case 'history':
      return `${d.step}  ${span(d.ms)}`
    case 'idle':
      return span(d.ms)
    case 'window':
      return d.focused ? 'focus' : 'blur'
    case 'system':
      return d.what
    default:
      return ''
  }
}

if (flag('walks')) {
  printWalks()
  process.exit(0)
}

let day = ''
let page: string | null | undefined
for (const e of events) {
  const d = new Date(e.at).toDateString()
  if (d !== day) {
    day = d
    page = undefined
    console.log(`\n── ${d} ──`)
  }
  // The page, when it changed under an event that isn't a view.
  if (e.kind !== 'view' && e.page !== page && e.page !== null) console.log(`          on ${title(e.page)}`)
  page = e.page
  console.log(`${clock(e.at)}  ${e.kind.padEnd(7)}  ${describe(e)}`)
}
if (events.length === 0) console.log(`No events since ${start.toDateString()}.`)

/** The walks under the rules, or with `--rules`, where other numbers read them otherwise. */
function printWalks(): void {
  if (index === null) fail(`No index at ${indexPath}: the rules read its nodes.`)
  const facts = readWalkFacts(index as unknown as SqlReader)
  const read = (rules: WalkRules) =>
    splitWalks(logged, rules)
      .map(w => compressWalk(w.events, rules, facts))
      .filter((w): w is CompressedWalk => w !== null)
  const summary = (w: CompressedWalk, rules: WalkRules) => {
    const steps = w.steps.map(s => `${s.stop ? '' : '('}${title(s.block)}${s.stop ? '' : ')'}`).join(' → ')
    const reach = walkEnds(w, rules).map(title)
    const day = onTheDay(w, rules) ? 'on the day' : 'too short for the day'
    return `${steps}\n          ${day}${reach.length > 0 ? `; Came by on ${reach.join(', ')}` : ''}`
  }
  const file = opt('rules')
  if (file === undefined) {
    let day = ''
    for (const w of read(WALK_RULES)) {
      const d = new Date(w.at).toDateString()
      if (d !== day) {
        day = d
        console.log(`\n── ${d} ──`)
      }
      console.log(`${clock(w.at)}  ${summary(w, WALK_RULES)}`)
    }
    return
  }
  const other = withRules(JSON.parse(readFileSync(resolve(file), 'utf8')) as Partial<WalkRules>)
  const before = new Map(read(WALK_RULES).map(w => [w.key, summary(w, WALK_RULES)]))
  const after = new Map(read(other).map(w => [w.key, summary(w, other)]))
  let changed = 0
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort((a, b) => a - b)) {
    const was = before.get(key)
    const now = after.get(key)
    if (was === now) continue
    changed++
    const at = logged.find(e => e.id === key)?.at
    console.log(`\n${at === undefined ? key : `${new Date(at).toDateString()} ${clock(at)}`}`)
    console.log(`  now:  ${was ?? '(no walk)'}`)
    console.log(`  with: ${now ?? '(no walk)'}`)
  }
  console.log(changed === 0 ? 'No walk reads otherwise.' : `\n${changed} walks read otherwise.`)
}

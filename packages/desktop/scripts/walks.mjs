#!/usr/bin/env node
// Print the walk log (TR2, docs/plans/trails.md): the last days' events from
// a workspace's walks.db, day by day, with each node's title from its index.
// Read-only, so it runs beside the app. TR3 adds the walks under its rules,
// and the comparison of two rules files.
//
//   node scripts/walks.mjs                 today, the open workspace
//   node scripts/walks.mjs --days 3        the last three days
//   node scripts/walks.mjs --only view,action
//   node scripts/walks.mjs --json          one event a line, as stored
//   node scripts/walks.mjs --workspace ~/Documents/showoff
//   node scripts/walks.mjs --data <app data folder>
//
// The app data folder is the packaged app's (and `pnpm dev`'s) by default.
// Uses Node's own SQLite (`node:sqlite`): better-sqlite3 here is built for
// Electron.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const flag = (name) => args.includes(`--${name}`)

const dataDir = resolve(opt('data') ?? join(homedir(), 'Library', 'Application Support', 'Aleph'))
const days = Number(opt('days') ?? 1)
const only = opt('only')?.split(',')

function fail(message) {
  console.error(message)
  process.exit(1)
}

function workspaceDir() {
  const given = opt('workspace')
  if (given !== undefined) return resolve(given.replace(/^~/, homedir()))
  const config = join(dataDir, 'config.json')
  if (!existsSync(config)) fail(`No config.json in ${dataDir}; pass --workspace.`)
  const dir = JSON.parse(readFileSync(config, 'utf8')).workspaceDir
  if (typeof dir !== 'string') fail(`${config} names no workspace; pass --workspace.`)
  return dir
}

// As `workspace-index.ts` keys it: the canonical folder path, hashed.
function indexFolder(dir) {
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
const events = walks
  .prepare('SELECT id, at, kind, block, page, detail FROM walk_events WHERE at >= ? ORDER BY at, id')
  .all(start.getTime())
  .map((e) => ({ ...e, detail: e.detail === null ? null : JSON.parse(e.detail) }))
  .filter((e) => only === undefined || only.includes(e.kind))

if (flag('json')) {
  for (const e of events) console.log(JSON.stringify(e))
  process.exit(0)
}

/** The detail keys that name a node (`walk-channels.ts`). */
const NODE_KEYS = new Set(['to', 'ref', 'property'])

const titleOf = index?.prepare('SELECT content FROM blocks WHERE id = ?')
const titles = new Map()
function title(id) {
  if (id === null || id === undefined) return ''
  if (!titles.has(id)) {
    const row = titleOf?.get(id)
    const text = row === undefined
      ? `(${id.slice(0, 8)}, gone)`
      : row.content.replace(/\[\[[^\]]*\]\[([^\]]*)\]\]/g, '$1').replace(/\[\[([^\]]*)\]\]/g, '$1').trim() || '(untitled)'
    titles.set(id, text.length > 60 ? `${text.slice(0, 59)}…` : text)
  }
  return titles.get(id)
}

const pad = (n) => String(n).padStart(2, '0')
const clock = (at) => {
  const d = new Date(at)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
const span = (ms) =>
  ms < 1000 ? `${ms} ms`
  : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s`
  : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`

function describe(e) {
  const d = e.detail ?? {}
  switch (e.kind) {
    case 'view': {
      const path = Array.isArray(d.stack) ? d.stack.slice(d.pathFrom ?? 0).map(title).join(' › ') : ''
      return `${title(e.block) || d.section || '?'}  via ${d.via}${path ? `  (${path})` : ''}`
    }
    case 'row':
      return `${title(e.block)}${d.title ? ' (title)' : ''}  ${span(d.ms)}`
    case 'peek':
      return `${d.open ? 'open' : 'close'} ${title(e.block)}`
    case 'action': {
      const repeat = typeof d.n === 'number' ? `  ×${d.n} to ${clock(d.last)}` : ''
      const made = Array.isArray(d.made) ? `  made ${d.made.map(title).join(', ')}` : ''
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

let day = ''
let page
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

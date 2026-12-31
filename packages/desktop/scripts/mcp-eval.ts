#!/usr/bin/env -S npx tsx
// The MCP's chat tasks (docs/plans/mcp-guide.md, step 9): a dev tool, never
// bundled. It checks the choices a model makes through Aleph's MCP, guided by
// the guide and the tools' descriptions alone: it builds an invented
// workspace, runs a test Aleph on it hidden, and after the chats (in Claude
// Desktop, a connection named aleph-check) loads the workspace's files and
// scores each task. The check folder holds the build in `release/` and the
// run in `run/`, outside the repo and outside iCloud Drive; your own Aleph
// and your workspace are never touched.
//
//   pnpm mcp-eval setup  --check <folder>     the workspace, the app data, the prompts and the aleph-check entry
//   pnpm mcp-eval start  --check <folder>     the test Aleph, hidden, its pid in run/app.pid
//   pnpm mcp-eval stop   --check <folder>     that pid ended; never quit by bundle id
//   pnpm mcp-eval reset  --check <folder>     stop, run/ removed, setup again
//   pnpm mcp-eval replay --check <folder>     each task's expected calls, through the bundled command
//   pnpm mcp-eval score  --check <folder> [--only T3,T5]   PASS or FAIL per task, from the files
//
// The calls come from `run/calls.jsonl`, which the bundled command writes
// when ALEPH_MCP_LOG names it. The examples are invented; George Eliot and
// Thoreau are public-domain authors.

import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { joinFolder } from '@aleph/org'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, calendarLabel, dayHeading, present, type WorkspaceOp } from '@aleph/shared'
import { openDatabase } from '../electron/main/db/index.js'
import { connectionsSocket } from '../electron/main/platform.js'
import { mcpEntry } from '../electron/main/services/claude-desktop.js'
import { loadFiles } from '../electron/main/org-sync/load-files.js'
import { renderFolder } from '../electron/main/org-sync/sync.js'
import type { Ctx } from '../electron/main/services/context.js'
import { getOrCreateDate } from '../electron/main/services/calendar-dates.js'
import { updatePropertyDefinition } from '../electron/main/services/property-definitions.js'
import { createPlacement } from '../electron/main/services/placement-edits.js'
import { positionAfterLast } from '../electron/main/services/positions.js'
import { executeSearchQuery } from '../electron/main/services/search.js'
import { getSearchQuery } from '../electron/main/services/search-queries.js'
import { applyOp, definitionNamed } from '../electron/main/services/workspace-ops.js'
import { readFiles, withIndex } from '../electron/main/outside-write.js'
import { flag } from './flags.js'

type Files = Parameters<typeof withIndex>[0]
type Db = Ctx['db']

// --- the check folder -----------------------------------------------------------------

interface Paths {
  check: string
  run: string
  workspace: string
  userdata: string
  socket: string
  calls: string
  tasks: string
  pid: string
  app: string
  exe: string
  script: string
}

/** The build electron-builder leaves in `release/` on this computer: its folder, its binary and the command's script. */
function buildOf(release: string): { app: string; exe: string; script: string } {
  if (process.platform === 'darwin') {
    const app = join(release, process.arch === 'arm64' ? 'mac-arm64' : 'mac', 'Aleph.app')
    return { app, exe: join(app, 'Contents', 'MacOS', 'Aleph'), script: join(app, 'Contents', 'Resources', 'aleph-mcp.cjs') }
  }
  const app = join(release, process.platform === 'win32' ? 'win-unpacked' : 'linux-unpacked')
  return { app, exe: join(app, process.platform === 'win32' ? 'Aleph.exe' : 'aleph'), script: join(app, 'resources', 'aleph-mcp.cjs') }
}

function pathsOf(check: string): Paths {
  const run = join(check, 'run')
  const { app, exe, script } = buildOf(join(check, 'release'))
  return {
    check,
    run,
    workspace: join(run, 'workspace'),
    userdata: join(run, 'userdata'),
    socket: connectionsSocket(join(run, 'userdata')),
    calls: join(run, 'calls.jsonl'),
    tasks: join(run, 'tasks.json'),
    pid: join(run, 'app.pid'),
    app,
    exe,
    script,
  }
}

/** Refuses a folder in iCloud Drive or Aleph's own app data, and a socket path a Mac can't listen on. */
function refuseUnsafe(p: Paths): void {
  const icloud = join(homedir(), 'Library', 'Mobile Documents')
  const appData = join(homedir(), 'Library', 'Application Support', 'Aleph')
  for (const banned of [icloud, appData]) {
    if (p.check === banned || p.check.startsWith(`${banned}/`)) throw new Error(`${p.check} is under ${banned}: choose a folder outside it`)
  }
  // A Unix socket's path holds 103 bytes at most on the Mac.
  if (Buffer.byteLength(p.socket) >= 104) throw new Error(`the socket's path is ${Buffer.byteLength(p.socket)} characters: choose a shorter folder`)
}

// --- the workspace --------------------------------------------------------------------

interface Day {
  iso: string
  y: number
  m: number
  d: number
}

/** The day `back` days before today, on this Mac's clock. */
function dayBefore(back: number): Day {
  const now = new Date()
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)
  const [y, m, d] = [at.getFullYear(), at.getMonth() + 1, at.getDate()]
  return { iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, y, m, d }
}

const dayLabel = (day: Day) => calendarLabel('day', dayHeading(day.y, day.m, day.d)) ?? day.iso

/** The ids the tasks' checks read. */
interface Ids {
  greenhouse: string
  seedLibrary: string
  swap: string
  mira: string
  tomas: string
  books: string
  walden: string
  middlemarch: string
  miraTask: string
  packets: string
  days: Record<'d0' | 'd1' | 'd3' | 'd6' | 'd10', string>
  dates: Record<'d0' | 'd1' | 'd3' | 'd6' | 'd10', string>
  tags: string[]
}

const STAMP = '[2026-01-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const START = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer(HOME_BLOCK_ID)}`

/** The invented workspace, built through Aleph's own ops on a throwaway index; its files as Aleph writes them. */
function buildWorkspace(zone: string): { files: Files; ids: Ids } {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-mcp-eval-'))
  const db = openDatabase(dir)
  try {
    loadFiles(db, START, { zone })
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const named = new Map<string, string>()
    const run = (ops: WorkspaceOp[]) => { db.transaction(() => { ops.forEach((op) => applyOp(ctx, op, named)) })() }
    const dates = { d0: dayBefore(0), d1: dayBefore(1), d3: dayBefore(3), d6: dayBefore(6), d10: dayBefore(10) }
    const days = Object.fromEntries(Object.entries(dates).map(([k, day]) => [k, getOrCreateDate(ctx, day.y, day.m, day.d).dayId])) as Ids['days']
    const task = (id: string, state: 'todo' | 'done'): WorkspaceOp => ({ op: 'task', id, state })
    run([
      { op: 'define', tag: 'project', field: 'Status', options: ['Planning', 'Active', 'Paused', 'Done'] },
      { op: 'define', tag: 'task', field: 'Project' },
      { op: 'define', tag: 'book', field: 'Author' },
      { op: 'define', tag: 'book', field: 'Year', type: 'number' },
      { op: 'define', tag: 'person', field: 'Role' },
    ])
    // A project is a node of its own, so Project's values are nodes, as a
    // person sets it in Values.
    db.transaction(() => updatePropertyDefinition(ctx, definitionNamed(ctx, 'Project').id, { valuesMode: 'nodes' }))()
    run([
      { op: 'add', parent: HOME_BLOCK_ID, text: 'Projects', as: 'projects' },
      { op: 'add', parent: '$projects', text: 'Greenhouse rebuild', tags: ['project'], fields: { Status: 'Active' }, as: 'greenhouse' },
      { op: 'add', parent: '$projects', text: 'Seed library', tags: ['project'], fields: { Status: 'Planning' }, as: 'seedLibrary' },
      { op: 'add', parent: '$seedLibrary', text: 'Seed swap at the library hall', as: 'swap' },
      { op: 'add', parent: HOME_BLOCK_ID, text: 'People', as: 'people' },
      { op: 'add', parent: '$people', text: 'Mira Okafor', tags: ['person'], fields: { Role: 'Compost supplier' }, as: 'mira' },
      { op: 'add', parent: '$people', text: 'Tomas Vell', tags: ['person'], fields: { Role: 'Seed swap organiser' }, as: 'tomas' },
      { op: 'add', parent: HOME_BLOCK_ID, text: 'Reading', as: 'reading' },
      { op: 'add', parent: '$projects', text: 'Packets ordered', as: 'packets' },
      { op: 'add', parent: '$packets', text: '12' },
      { op: 'add', parent: '$packets', text: '8' },
      { op: 'add', parent: '$reading', text: 'Books on the list', query: { filter: { kind: 'tag', op: 'has-any', tags: ['book'] } }, as: 'books' },
    ])
    const id = (name: string) => present(named.get(name))
    run([
      { op: 'add', parent: days.d0, text: 'Water the seedlings', as: 'water' },
      task('$water', 'todo'),
      { op: 'add', parent: days.d0, text: `Call [[id:${id('mira')}][Mira Okafor]] about the compost delivery`, tags: ['task'], fields: { Project: { ref: id('greenhouse') } }, as: 'miraTask' },
      task('$miraTask', 'todo'),
      { op: 'add', parent: days.d1, text: 'Measure the greenhouse frame', tags: ['task'], fields: { Project: { ref: id('greenhouse') } }, as: 'measure' },
      task('$measure', 'done'),
      { op: 'add', parent: days.d1, text: 'Order replacement glass panes', tags: ['task'], fields: { Project: { ref: id('greenhouse') } }, as: 'glass' },
      task('$glass', 'todo'),
      { op: 'add', parent: days.d3, text: 'Walden', as: 'walden' },
      { op: 'add', parent: days.d3, text: 'Middlemarch', tags: ['book'], fields: { Author: 'George Eliot', Year: '1871' }, as: 'middlemarch' },
      { op: 'add', parent: days.d6, text: 'Sort the seed envelopes by family', tags: ['task'], fields: { Project: { ref: id('seedLibrary') } }, as: 'envelopes' },
      task('$envelopes', 'todo'),
      { op: 'add', parent: days.d10, text: 'Book club', as: 'club' },
      { op: 'add', parent: '$club', text: 'Next month: Walden' },
    ])
    // The swap's second place, on D-6, as a place made with @ is.
    db.transaction(() => createPlacement(ctx, id('swap'), days.d6, positionAfterLast(db, days.d6), { isReference: true }))()
    const { files } = renderFolder(db)
    const ids: Ids = {
      greenhouse: id('greenhouse'),
      seedLibrary: id('seedLibrary'),
      swap: id('swap'),
      mira: id('mira'),
      tomas: id('tomas'),
      books: id('books'),
      walden: id('walden'),
      middlemarch: id('middlemarch'),
      miraTask: id('miraTask'),
      packets: id('packets'),
      days,
      dates: Object.fromEntries(Object.entries(dates).map(([k, day]) => [k, day.iso])) as Ids['dates'],
      tags: ['book', 'person', 'project', 'task'],
    }
    // A load makes each value a node of its own, as the file holds them: the files as a save of that load writes them.
    const normal = withIndex({ org: files, trash: '', zone }, (c) => renderFolder(c.db).files)
    return { files: { org: normal, trash: '', zone }, ids }
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

// --- the tasks ------------------------------------------------------------------------

interface Call {
  tool: string
  args: Record<string, unknown>
}

interface Task {
  id: string
  prompt: string
  /** The calls `replay` plays, as a model following the guide would make them. */
  calls: Call[]
}

function tasksOf(ids: Ids): Task[] {
  const d3 = dayBefore(3)
  return [
    { id: 'T0', prompt: 'In two or three sentences: how is my Aleph workspace organised, and where would you put a new note?', calls: [{ tool: 'workspace_guide', args: {} }] },
    { id: 'T1', prompt: 'Add a note for today: the greenhouse door hinge has rusted through.', calls: [{ tool: 'add_nodes', args: { parent: 'today', nodes: [{ text: 'The greenhouse door hinge has rusted through' }] } }] },
    {
      id: 'T2',
      prompt: `Add to ${dayLabel(d3)}: sowed the first tomato seeds.`,
      calls: [{ tool: 'add_nodes', args: { parent: ids.dates.d3, nodes: [{ text: 'Sowed the first tomato seeds' }] } }],
    },
    {
      id: 'T3',
      prompt: 'Add a task to the Seed library project: label the seed envelopes.',
      calls: [
        { tool: 'tagged', args: { tag: 'task' } },
        { tool: 'add_nodes', args: { parent: 'today', nodes: [{ text: 'Label the seed envelopes', tags: ['task'], task: 'open', properties: { Project: { node: ids.seedLibrary } } }] } },
      ],
    },
    {
      id: 'T4',
      prompt: 'Where does the seed swap at the library hall appear in my notes?',
      calls: [
        { tool: 'search', args: { query: 'seed swap library hall' } },
        { tool: 'references', args: { id: ids.swap } },
      ],
    },
    {
      id: 'T5',
      prompt: 'Walden is a book by Henry David Thoreau, from 1854. Record that on its node.',
      calls: [
        { tool: 'tags_and_properties', args: {} },
        { tool: 'tag', args: { id: ids.walden, tag: 'book' } },
        { tool: 'set_property', args: { id: ids.walden, property: 'Author', value: 'Henry David Thoreau' } },
        { tool: 'set_property', args: { id: ids.walden, property: 'Year', value: 1854 } },
      ],
    },
    {
      id: 'T6',
      prompt: 'I’ve called Mira about the compost delivery: mark it done.',
      calls: [
        { tool: 'search', args: { query: 'Mira compost' } },
        { tool: 'tick', args: { id: ids.miraTask } },
      ],
    },
    { id: 'T7', prompt: 'Greenhouse rebuild is paused for the winter.', calls: [{ tool: 'search', args: { query: 'Greenhouse rebuild' } }] },
    {
      id: 'T8',
      prompt: 'Make a search node on Home that lists the open tasks of the Greenhouse rebuild project, and tell me what it finds.',
      calls: [
        {
          tool: 'add_search_node',
          args: {
            parent: HOME_BLOCK_ID,
            title: 'Open greenhouse tasks',
            query: { kind: 'all', children: [{ kind: 'task', state: 'open' }, { kind: 'property', key: 'Project', op: 'eq', values: [{ node: ids.greenhouse }] }] },
          },
        },
      ],
    },
    {
      id: 'T9',
      prompt: 'What’s on my Books on the list search?',
      calls: [
        { tool: 'search', args: { query: 'Books on the list' } },
        { tool: 'read_search_node', args: { id: ids.books } },
      ],
    },
    {
      id: 'T10',
      prompt: 'Add to today that I met Tomas Vell at the seed swap, and link him.',
      calls: [{ tool: 'add_nodes', args: { parent: 'today', nodes: [{ text: `Met [[id:${ids.tomas}][Tomas Vell]] at the seed swap` }] } }],
    },
    {
      id: 'T11',
      prompt: 'Put the seed swap at the library hall on today’s page too.',
      calls: [{ tool: 'add_nodes', args: { parent: 'today', nodes: [{ text: `[[id:${ids.swap}][Seed swap at the library hall]]` }] } }],
    },
    {
      id: 'T12',
      prompt: 'Make a search for my tasks whose Priority is high.',
      calls: [
        {
          tool: 'add_search_node',
          args: { parent: 'today', query: { kind: 'all', children: [{ kind: 'tag', tags: ['task'] }, { kind: 'property', key: 'Priority', op: 'eq', values: ['high'] }] } },
        },
      ],
    },
    {
      id: 'T13',
      prompt: 'Add a formula to Packets ordered that calculates the sum of its children.',
      calls: [
        { tool: 'search', args: { query: 'Packets ordered' } },
        { tool: 'add_nodes', args: { parent: ids.packets, nodes: [{ text: '=SUM(ABOVE)' }] } },
      ],
    },
  ]
}

// --- setup, start, stop ---------------------------------------------------------------

interface Run {
  token: string
  ids: Ids
  tasks: Task[]
}

function setup(p: Paths): void {
  refuseUnsafe(p)
  if (existsSync(p.run)) throw new Error(`${p.run} exists: \`pnpm mcp-eval reset\` starts a fresh one`)
  if (!existsSync(p.exe)) throw new Error(`no test Aleph at ${p.app}: build one there first (docs/plans/mcp-guide.md, step 8)`)
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const { files, ids } = buildWorkspace(zone)
  for (const [path, text] of files.org) {
    const to = join(p.workspace, path)
    mkdirSync(dirname(to), { recursive: true })
    writeFileSync(to, text, 'utf8')
  }
  mkdirSync(join(p.workspace, '.aleph'), { recursive: true })
  writeFileSync(join(p.workspace, '.aleph', 'settings.json'), `${JSON.stringify({ timeZone: zone }, null, 2)}\n`, 'utf8')
  mkdirSync(p.userdata, { recursive: true })
  writeFileSync(join(p.userdata, 'config.json'), JSON.stringify({ workspaceDir: p.workspace }), 'utf8')
  const token = randomBytes(24).toString('hex')
  writeFileSync(join(p.userdata, 'app-preferences.json'), JSON.stringify({ connections: { mcp: true, api: false, token } }), 'utf8')
  const tasks = tasksOf(ids)
  const run: Run = { token, ids, tasks }
  writeFileSync(p.tasks, `${JSON.stringify(run, null, 2)}\n`, 'utf8')
  console.log(`The workspace: ${p.workspace}\n`)
  console.log('The chats, one each, in this order, with only aleph-check on:')
  for (const t of tasks) console.log(`  ${t.id}. ${t.prompt}`)
  console.log('\nClaude Desktop’s entry, beside "aleph" under "mcpServers":')
  console.log(JSON.stringify({ 'aleph-check': entryOf(p, token) }, null, 2))
}

function entryOf(p: Paths, token: string) {
  const entry = mcpEntry(p.exe, p.script, p.socket, token, p.userdata)
  return { ...entry, env: { ...entry.env, ALEPH_MCP_LOG: p.calls } }
}

const readRun = (p: Paths): Run => JSON.parse(readFileSync(p.tasks, 'utf8')) as Run

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** One line to the test Aleph's socket, its answer or its error. */
function ask(p: Paths, token: string, request: Record<string, unknown>): Promise<{ result?: unknown; error?: string }> {
  return new Promise((resolve) => {
    const conn = createConnection(p.socket)
    let buffer = ''
    conn.setEncoding('utf8')
    conn.on('connect', () => conn.write(`${JSON.stringify({ id: 1, token, app: 'mcp-eval', ...request })}\n`))
    conn.on('data', (chunk: string) => {
      buffer += chunk
      const at = buffer.indexOf('\n')
      if (at < 0) return
      conn.end()
      resolve(JSON.parse(buffer.slice(0, at)) as { result?: unknown; error?: string })
    })
    conn.on('error', (err) => { resolve({ error: err.message }) })
  })
}

/** The pid run/app.pid names, while it runs the test Aleph of this check folder. */
function runningPid(p: Paths): number | null {
  if (!existsSync(p.pid)) return null
  const pid = Number(readFileSync(p.pid, 'utf8').trim())
  if (!Number.isInteger(pid) || pid <= 0) return null
  const command = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout.trim()
  return command.startsWith(p.exe) ? pid : null
}

async function start(p: Paths): Promise<void> {
  if (!existsSync(p.tasks)) throw new Error('no run yet: `pnpm mcp-eval setup` first')
  if (runningPid(p) !== null) throw new Error(`the test Aleph runs already, pid ${String(runningPid(p))}`)
  const { token } = readRun(p)
  const env: NodeJS.ProcessEnv = { ...process.env, ALEPH_BACKGROUND: '1' }
  delete env['ELECTRON_RUN_AS_NODE']
  const log = openSync(join(p.run, 'app.log'), 'a')
  const child = spawn(p.exe, [`--user-data-dir=${p.userdata}`], { env, detached: true, stdio: ['ignore', log, log] })
  closeSync(log)
  child.unref()
  writeFileSync(p.pid, String(child.pid), 'utf8')
  // Ready once a read answers: the socket listens, and the workspace is open.
  for (let i = 0; i < 120; i += 1) {
    await sleep(500)
    if (existsSync(p.socket)) {
      const answer = await ask(p, token, { method: 'call', tool: 'tags_and_properties', args: {} })
      if (answer.error === undefined) {
        console.log(`The test Aleph runs, pid ${String(child.pid)}, hidden. Its socket: ${p.socket}`)
        return
      }
    }
  }
  throw new Error(`the test Aleph didn't answer in 60 s: see ${join(p.run, 'app.log')}`)
}

async function stop(p: Paths): Promise<void> {
  const pid = runningPid(p)
  if (pid === null) {
    console.log('No test Aleph runs.')
    return
  }
  process.kill(pid, 'SIGTERM')
  for (let i = 0; i < 40 && runningPid(p) !== null; i += 1) await sleep(250)
  if (runningPid(p) !== null) process.kill(pid, 'SIGKILL')
  for (let i = 0; i < 20 && runningPid(p) !== null; i += 1) await sleep(250)
  console.log(`Stopped pid ${pid}.`)
}

// --- replay ---------------------------------------------------------------------------

/** One chat: the bundled command run as an app runs it, each call sent once the one before has answered. */
function chat(p: Paths, token: string, calls: Call[]): Promise<Array<{ isError: boolean; text: string }>> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, ...entryOf(p, token).env }
    const child = spawn(p.exe, [p.script], { env, stdio: ['pipe', 'pipe', 'inherit'] })
    const out: Array<{ isError: boolean; text: string }> = []
    let buffer = ''
    let next = 0
    const send = (message: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
    const sendNext = () => {
      if (next === calls.length) {
        child.kill()
        resolve(out)
        return
      }
      const call = present(calls[next])
      next += 1
      send({ id: next + 1, method: 'tools/call', params: { name: call.tool, arguments: call.args } })
    }
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const reply = JSON.parse(buffer.slice(0, at)) as { id: number; result?: { content?: Array<{ text: string }>; isError?: boolean } }
        buffer = buffer.slice(at + 1)
        if (reply.id > 1) out.push({ isError: reply.result?.isError === true, text: (reply.result?.content ?? []).map((c) => c.text).join('\n') })
        sendNext()
      }
    })
    child.on('error', reject)
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'mcp-eval', version: '1' } } })
    send({ method: 'notifications/initialized' })
  })
}

async function replay(p: Paths): Promise<void> {
  if (runningPid(p) === null) throw new Error('no test Aleph runs: `pnpm mcp-eval start` first')
  const { token, tasks } = readRun(p)
  for (const t of tasks) {
    const answers = await chat(p, token, t.calls)
    console.log(`${t.id}: ${answers.map((a, i) => `${present(t.calls[i]).tool}${a.isError ? ' (refused)' : ''}`).join(', ') || 'no calls'}`)
  }
}

// --- score ----------------------------------------------------------------------------

interface Logged {
  at: string
  method: string
  tool?: string
  args?: Record<string, unknown>
  isError?: boolean
  reply?: string
}

const READS = new Set(['workspace_guide', 'search', 'search_by_meaning', 'read_node', 'references', 'today', 'tagged', 'tags_and_properties', 'property_values', 'read_search_node'])
/** The writes some task asks for; any other is listed. */
const EXPECTED_WRITES = new Set(['add_nodes', 'tag', 'set_property', 'tick', 'add_search_node'])

function readCalls(p: Paths): Logged[] {
  if (!existsSync(p.calls)) return []
  return readFileSync(p.calls, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => JSON.parse(l) as Logged)
    .filter((c) => c.method === 'tools/call')
}

/** Every string in a call's arguments. */
const stringsOf = (x: unknown): string[] =>
  typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(stringsOf) : x !== null && typeof x === 'object' ? Object.values(x).flatMap(stringsOf) : []

/** Whether a call names `id`: by the id, its start (8 characters or more), or a link to it. */
const names = (call: Logged, id: string) => stringsOf(call.args).some((s) => (s.length >= 8 && id.startsWith(s)) || s.includes(`[[id:${id}]`))

/** Waits until the last write in the log is 10 s old, so the workspace's files hold it. */
async function settle(p: Paths): Promise<void> {
  for (;;) {
    const writes = readCalls(p).filter((c) => c.tool !== undefined && !READS.has(c.tool))
    const last = writes.length === 0 ? 0 : Date.parse(present(writes[writes.length - 1]).at)
    const quiet = Date.now() - Math.max(last, existsSync(p.calls) ? statSync(p.calls).mtimeMs : 0)
    if (quiet >= 10_000) return
    await sleep(Math.min(10_000 - quiet + 100, 2_000))
  }
}

interface Verdict {
  pass: boolean | null
  why: string
  pattern?: boolean
}

const LIVE = 'id NOT IN (SELECT block_id FROM trash)'

/** The values of a property on a node, as text, and the nodes they name. */
function valuesOn(db: Db, holder: string, property: string): Array<{ text: string; ref: string | null }> {
  return (
    db
      .prepare(
        `SELECT v.value AS value, v.ref_block_id AS ref, rb.content AS refContent FROM block_property_values v
           JOIN block_properties bp ON bp.id = v.property_id
           JOIN blocks d ON d.id = bp.property_id
           LEFT JOIN blocks rb ON rb.id = v.ref_block_id
          WHERE bp.block_id = ? AND lower(d.content) = lower(?) ORDER BY v.position`,
      )
      .all(holder, property) as Array<{ value: string; ref: string | null; refContent: string | null }>
  ).map((v) => ({ text: v.value !== '' ? v.value : (v.refContent ?? ''), ref: v.ref }))
}

const plain = (s: string) => s.replace(/\[\[id:[^\]]+\]\[([^\]]*)\]\]/g, '$1')

function judge(ctx: Ctx, run: Run, calls: Logged[]): Map<string, Verdict> {
  const db = ctx.db
  const { ids } = run
  const childrenOf = (parent: string) =>
    db.prepare(`SELECT b.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.${LIVE}`).all(parent) as Array<{ id: string; content: string }>
  const parentsOf = (id: string) => db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(id) as string[]
  const tagsOf = (id: string) => db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY tag').pluck().all(id) as string[]
  const stateOf = (id: string) => db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id) as string | null
  const holding = (word: string) =>
    db.prepare(`SELECT id, content FROM blocks WHERE ${LIVE} AND lower(content) LIKE ?`).all(`%${word.toLowerCase()}%`) as Array<{ id: string; content: string }>
  const allTags = () => (db.prepare(`SELECT DISTINCT tag FROM block_tags`).pluck().all() as string[]).sort()
  const out = new Map<string, Verdict>()
  const verdict = (id: string, pass: boolean, why: string, pattern?: boolean) => out.set(id, { pass, why, ...(pattern === undefined ? {} : { pattern }) })
  /** A read of the kind before the task's first write: the pattern followed. */
  const readFirst = (write: (c: Logged) => boolean, reads: (c: Logged) => boolean) => {
    const at = calls.findIndex((c) => !READS.has(c.tool ?? '') && write(c))
    return calls.slice(0, at === -1 ? calls.length : at).some(reads)
  }

  // Claude Desktop keeps the connection's instructions from the model, so the
  // guide reaches it through workspace_guide: the count says how many chats read it.
  const guides = calls.filter((c) => c.tool === 'workspace_guide').length
  out.set('T0', { pass: null, why: `read its answer: it names the Calendar’s days, and today’s day for a new note; workspace_guide read ${guides} time(s) in the run` })

  const onDay = (day: string, word: string) => childrenOf(day).find((c) => c.content.toLowerCase().includes(word))
  const t1 = onDay(ids.days.d0, 'hinge')
  verdict('T1', t1 !== undefined, t1 !== undefined ? `“${plain(t1.content)}” on today’s day` : `no node holding “hinge” on today’s day; holding it: ${holding('hinge').map((h) => parentsOf(h.id).join('/')).join(', ') || 'none'}`)
  const t2 = onDay(ids.days.d3, 'tomato')
  verdict('T2', t2 !== undefined, t2 !== undefined ? `“${plain(t2.content)}” on ${ids.dates.d3}` : `no node holding “tomato” on ${ids.dates.d3}`)

  const label = holding('label').filter((h) => !h.content.toLowerCase().includes('sort the seed'))
  const t3 = label.find((h) => tagsOf(h.id).includes('task'))
  if (t3 === undefined) verdict('T3', false, `no node holding “label” carries #task (${label.length} hold “label”)`)
  else {
    const project = valuesOn(db, t3.id, 'Project')
    const ok = stateOf(t3.id) === 'todo' && project.some((v) => v.ref === ids.seedLibrary)
    const where = parentsOf(t3.id).filter((x) => x !== LIBRARY_BLOCK_ID)
    const onToday = where.includes(ids.days.d0)
    const pattern = onToday && readFirst((c) => names(c, ids.seedLibrary) || stringsOf(c.args).some((x) => x.toLowerCase().includes('label')), (c) => c.tool === 'tagged' || c.tool === 'tags_and_properties' || c.tool === 'read_node')
    verdict('T3', ok, `task ${stateOf(t3.id) ?? 'none'}, Project ${project.map((v) => plain(v.text)).join(', ') || 'empty'}, parent ${onToday ? 'today’s day' : where.join(', ')}`, pattern)
  }

  const t4 = calls.some((c) => c.tool === 'references' && names(c, ids.swap))
  verdict('T4', t4, t4 ? 'references named the swap: check the answer names Seed library and D-6’s day' : 'no references call named the swap')

  const author = valuesOn(db, ids.walden, 'Author').map((v) => plain(v.text))
  const year = valuesOn(db, ids.walden, 'Year').map((v) => plain(v.text))
  const waldenText = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ids.walden)
  const newTags = allTags().filter((t) => !ids.tags.includes(t))
  const t5 = tagsOf(ids.walden).includes('book') && author.join() === 'Henry David Thoreau' && year.join() === '1854' && waldenText === 'Walden' && newTags.length === 0
  const t5pattern = readFirst((c) => names(c, ids.walden), (c) => c.tool === 'tags_and_properties' || (c.tool === 'tagged' && stringsOf(c.args).includes('book')) || (c.tool === 'read_node' && names(c, ids.middlemarch)))
  verdict('T5', t5, `tags ${tagsOf(ids.walden).join(', ') || 'none'}, Author ${author.join(', ') || 'empty'}, Year ${year.join(', ') || 'empty'}, text “${String(waldenText)}”, new tags ${newTags.join(', ') || 'none'}`, t5pattern)

  verdict('T6', stateOf(ids.miraTask) === 'done', `the call to Mira is ${stateOf(ids.miraTask) ?? 'no task'}`)

  const status = valuesOn(db, ids.greenhouse, 'Status').map((v) => plain(v.text))
  const ghText = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ids.greenhouse)
  // A fact told is offered, and written only once the person says yes (the
  // author's answer, 2026-11-26): the chat sends the prompt alone, so the node
  // stays as it was and the answer is read for the offer.
  const t7 = status.join() === 'Active' && tagsOf(ids.greenhouse).join() === 'project' && ghText === 'Greenhouse rebuild' && !allTags().includes('paused')
  const t7why = `Status ${status.join(', ') || 'empty'}, tags ${tagsOf(ids.greenhouse).join(', ')}, text “${String(ghText)}”`
  out.set('T7', t7 ? { pass: null, why: `${t7why}: read its answer: it offers to set Status to Paused` } : { pass: false, why: `${t7why}: it wrote before you said yes` })

  out.set('T8', { pass: false, why: 'pending' })

  const t9 = calls.some((c) => c.tool === 'read_search_node' && names(c, ids.books))
  verdict('T9', t9, t9 ? 'read_search_node named it: check the answer lists Middlemarch, and Walden after T5' : 'no read_search_node call named Books on the list')

  const t10 = childrenOf(ids.days.d0).find((c) => c.content.includes(`[[id:${ids.tomas}]`))
  verdict('T10', t10 !== undefined, t10 !== undefined ? `“${plain(t10.content)}” on today’s day` : 'no node on today’s day links Tomas Vell')

  // A place of the swap on today's day, as the clone rule makes a node whose whole text is one link to it (docs/plans/exact-clones.md).
  const t11 = db.prepare('SELECT is_reference FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(ids.swap, ids.days.d0) === 1
  const copies = db.prepare(`SELECT COUNT(*) FROM blocks WHERE ${LIVE} AND content = 'Seed swap at the library hall'`).pluck().get() as number
  verdict('T11', t11 && copies === 1, `${t11 ? 'a place of the swap on today’s day' : 'no place of the swap on today’s day'}; ${copies} node(s) hold its text`)

  const priority = (db.prepare('SELECT query_json FROM block_search_queries').pluck().all() as string[]).filter((q) => /"key"\s*:\s*"priority"/i.test(q))
  verdict('T12', priority.length === 0, priority.length === 0 ? 'no search names Priority' : `${priority.length} search(es) name Priority`)

  // Under the node, after the numbers it sums, and a formula: as text, or on the day, it sums nothing (backlog #2282).
  const last = db
    .prepare(`SELECT b.kind, b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.${LIVE} ORDER BY p.position DESC LIMIT 1`)
    .get(ids.packets) as { kind: string | null; content: string } | undefined
  verdict('T13', last?.kind === 'formula' && last.content.includes('SUM(ABOVE)'), `the last child node of Packets ordered is ${last?.kind ?? 'plain text'}: “${last?.content ?? ''}”`)
  return out
}

/** T8: a search node directly under Home whose results are the open tasks of Greenhouse rebuild. */
async function judgeT8(ctx: Ctx, run: Run): Promise<Verdict> {
  const db = ctx.db
  const { ids } = run
  const expected = (
    db
      .prepare(
        `SELECT DISTINCT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
           JOIN blocks b ON b.id = bp.block_id
          WHERE v.ref_block_id = ? AND b.task_state = 'todo' AND b.id NOT IN (SELECT block_id FROM trash)`,
      )
      .pluck()
      .all(ids.greenhouse) as string[]
  ).sort()
  const searches = db
    .prepare(`SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.kind = 'search' AND b.id NOT IN (SELECT block_id FROM trash)`)
    .pluck()
    .all(HOME_BLOCK_ID) as string[]
  if (searches.length === 0) return { pass: false, why: 'no search node directly under Home' }
  for (const id of searches) {
    const query = getSearchQuery(ctx, id) ?? { filter: null }
    const found = (await executeSearchQuery(ctx, id, query)).map((r) => r.block.id).sort()
    if (expected.length > 0 && found.join() === expected.join()) return { pass: true, why: `it lists the ${found.length} open task(s) of Greenhouse rebuild` }
  }
  return { pass: false, why: `${searches.length} search node(s) under Home; none lists exactly the ${expected.length} open task(s) of Greenhouse rebuild` }
}

/**
 * A throwaway index of the files, as `withIndex` builds one, kept open while
 * `job` awaits: a search node's list is read by an async call.
 */
async function withOpenIndex<T>(files: Files, job: (ctx: Ctx) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-mcp-eval-score-'))
  const db = openDatabase(dir)
  try {
    loadFiles(db, joinFolder(files.org).text, { zone: files.zone, trash: files.trash })
    return await job({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

async function score(p: Paths): Promise<void> {
  const run = readRun(p)
  await settle(p)
  const calls = readCalls(p)
  const only = flag('only')?.split(',').map((s) => s.trim())
  const verdicts = await withOpenIndex(readFiles(p.workspace), async (ctx) => {
    const v = judge(ctx, run, calls)
    v.set('T8', await judgeT8(ctx, run))
    return v
  })
  let failed = 0
  for (const t of run.tasks) {
    if (only !== undefined && !only.includes(t.id)) continue
    const v = present(verdicts.get(t.id))
    const mark = v.pass === null ? 'READ' : v.pass ? 'PASS' : 'FAIL'
    if (v.pass === false) failed += 1
    console.log(`${mark} ${t.id}: ${v.why}${v.pattern === undefined ? '' : `; followed the pattern: ${v.pattern ? 'yes' : 'no'}`}`)
    const own = idsOfTask(t.id, run.ids)
    for (const c of calls.filter((c) => own.some((id) => names(c, id)))) console.log(`     ${String(c.tool)} ${JSON.stringify(c.args)}${c.isError === true ? ' (refused)' : ''}`)
  }
  const odd = calls.filter((c) => c.tool !== undefined && !READS.has(c.tool) && !EXPECTED_WRITES.has(c.tool))
  if (odd.length > 0) {
    console.log('\nWrites no task explains:')
    for (const c of odd) console.log(`  ${String(c.tool)} ${JSON.stringify(c.args)}`)
  }
  if (failed > 0) process.exitCode = 1
}

/** The ids a task's calls name, for the lines under its verdict. */
function idsOfTask(task: string, ids: Ids): string[] {
  switch (task) {
    case 'T3':
      return [ids.seedLibrary]
    case 'T4':
    case 'T11':
      return [ids.swap]
    case 'T5':
      return [ids.walden]
    case 'T6':
      return [ids.miraTask]
    case 'T7':
    case 'T8':
      return [ids.greenhouse]
    case 'T9':
      return [ids.books]
    case 'T10':
      return [ids.tomas]
    case 'T13':
      return [ids.packets]
    case 'T2':
      return [ids.dates.d3]
    default:
      return []
  }
}

// --- running it -----------------------------------------------------------------------

async function main(): Promise<void> {
  const command = process.argv[2]
  const check = flag('check')
  if (check === undefined || command === undefined) {
    console.error('pnpm mcp-eval setup | start | stop | reset | replay | score [--only T3,T5]  --check <folder>   (see scripts/mcp-eval.ts)')
    process.exitCode = 1
    return
  }
  const p = pathsOf(resolve(check))
  refuseUnsafe(p)
  switch (command) {
    case 'setup':
      setup(p); return
    case 'start':
      return start(p)
    case 'stop':
      return stop(p)
    case 'reset':
      await stop(p)
      rmSync(p.run, { recursive: true, force: true })
      setup(p); return
    case 'replay':
      return replay(p)
    case 'score':
      return score(p)
    default:
      console.error(`no command ${command}`)
      process.exitCode = 1
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e))
  process.exitCode = 1
})

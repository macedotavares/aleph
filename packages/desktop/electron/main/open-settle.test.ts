// The fields the last session owed, settled in turns before the open (E104,
// docs/plans/e104-relaunch-fields-owed.md, `open-settle.ts`). A relaunch
// owing more than a turn answers the window at once with the opening state,
// settles a chunk of nodes a turn, and serves an index the settle of every
// row leaves alone. A switch between turns stops them and lets the folder's
// lock go; the next open settles the rest.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { WorkspaceStatus } from '@aleph/shared'
import Sqlite from 'better-sqlite3'
import { DB_FILENAME, openDatabase } from './db/index.js'
import { owedWaiting, startOwedSettle } from './open-settle.js'
import { writeFolderText } from './org-sync/test-support.js'
import { addTag, deleteTag } from './services/tag-edits.js'
import { createBlock } from './services/block-edits.js'
import { addTagProperty } from './services/tag-schema.js'
import { addPropertyValue, getBlockProperties } from './services/block-properties.js'
import { createPropertyDefinition } from './services/property-definitions.js'
import { settlePins } from './services/place-pins.js'
import { positionAfterLast } from './services/positions.js'
import { fieldRowId, settleEveryField } from './services/tag-fields.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import type { RunningJob, WorkspaceJobs } from './workspace-jobs.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const HOME = '00000000-0000-0000-0000-000000000008'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note worth keeping
${drawer('aa000000-0000-4000-a000-000000000001')}`

let root: string
let folder: string
const sessions: WorkspaceSession[] = []
/** The turns a case started and the connections it opened on the log, stopped before the folder goes. */
const runs: RunningJob[] = []
const looks: Sqlite.Database[] = []

/**
 * A case that makes owed rows takes its own limit: `owe` takes 1.2 s for 1,100 rows and 2.0 s for 2,100 on the Mac,
 * and 6 to 10 s on the cloud's machine, past vitest's 5 s (MD1, docs/test-audit.md).
 */
const OWING = { timeout: 30_000 }

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-open-settle-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
})

afterEach(() => {
  // A case that timed out leaves nothing running: its turns and its look at the log would read the folder removed below.
  for (const run of runs.splice(0)) run.stop()
  for (const look of looks.splice(0)) if (look.open) look.close()
  for (const s of sessions.splice(0)) s.close()
  rmSync(root, { recursive: true, force: true })
})

const status = (dir = folder): WorkspaceStatus => ({ path: join(dir, 'home.org'), dir, status: 'ready' })

/** A session on `host`, hearing each status; the other threads stay in-process as the tests run them. */
function sessionOn(host: WorkspaceJobs | undefined, statuses: WorkspaceStatus[], appDir = join(root, 'app')): WorkspaceSession {
  const s = createWorkspaceSession(
    appDir,
    'build-1',
    () => null,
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
    (st) => void statuses.push(st),
  )
  sessions.push(s)
  return s
}

const ready = async (s: WorkspaceSession) => {
  await vi.waitFor(
    () => {
      expect(s.getStatus().status).toBe('ready')
    },
    { timeout: 10_000 },
  )
}

/**
 * A first session that leaves `rows` nodes owing their field to the next
 * open: a field bound to #project, `rows` rows carrying it with a value
 * naming one node, then #project deleted. Answers the first row.
 */
function owe(rows: number): string {
  const s = sessionOn(undefined, [])
  s.open(status())
  const ctx = s.getCtx()
  if (ctx === null) throw new Error('the first session did not open')
  let first = ''
  ctx.db.transaction(() => {
    const stage = createPropertyDefinition(ctx, 'stage', 'free', false)
    addTagProperty(ctx, 'project', stage.id)
    const drafting = createBlock(ctx, 'Drafting', null, HOME, positionAfterLast(ctx.db, HOME)).block.id
    for (let i = 0; i < rows; i++) {
      const row = createBlock(ctx, `Row ${String(i)}`, null, HOME, positionAfterLast(ctx.db, HOME)).block.id
      if (i === 0) first = row
      addTag(ctx, row, 'project')
      addPropertyValue(ctx, { id: fieldRowId(row, stage.id), blockId: row, propertyId: stage.id }, 'Drafting', drafting)
    }
    deleteTag(ctx, 'project')
  })()
  // The values' pins, settled as the session's first page read settles them: what the next open logs stands alone.
  settlePins(ctx.db)
  s.close()
  sessions.splice(sessions.indexOf(s), 1)
  return first
}

const count = (s: WorkspaceSession, table: string): number => {
  const ctx = s.getCtx()
  if (ctx === null) throw new Error('no workspace open')
  return ctx.db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get() as number
}

describe('the fields the last session owed, settled in turns before the open', () => {
  it('a relaunch owing more nodes than a turn answers at once with the opening state, and serves once the turns have settled them', OWING, async () => {
    const row = owe(1_100)
    const statuses: WorkspaceStatus[] = []
    const s = sessionOn(undefined, statuses)
    s.open(status())
    expect(s.getStatus().status).toBe('opening')
    expect(s.getCtx()).toBeNull()
    await ready(s)
    expect(count(s, 'fields_owed')).toBe(0)
    expect(count(s, 'pin_changes')).toBe(0)
    const ctx = s.getCtx()
    if (ctx === null) throw new Error('no workspace open')
    expect(getBlockProperties(ctx, row).find((p) => p.key === 'stage')?.source).toBe('adhoc')
    // The index the session serves is the one the settle of every row leaves alone.
    const before = ctx.db.prepare('SELECT total_changes()').pluck().get() as number
    let changed = -1
    try {
      ctx.db.transaction(() => {
        settleEveryField(ctx.db)
        changed = (ctx.db.prepare('SELECT total_changes()').pluck().get() as number) - before
        throw new Error('rolled back')
      })()
    } catch (err) {
      if (!(err instanceof Error) || err.message !== 'rolled back') throw err
    }
    expect(changed).toBe(0)
    expect(statuses.map((st) => st.status)).toEqual(['opening', 'ready'])
    // The opening carries the settle's count from its first status (EA15d), and the workspace none.
    expect(statuses[0]?.progress).toMatchObject({ phase: 'settle', done: 1_000, unit: 'nodes' })
    expect(statuses[0]?.progress?.total).toBeGreaterThanOrEqual(1_100)
    expect(statuses[1]?.progress).toBeUndefined()
  })

  it('the turns report how many nodes are settled of how many, after the first turn and never faster than every 100 ms (EA15d)', OWING, async () => {
    owe(2_100)
    const dir = workspaceIndexDir(join(root, 'app'), folder)
    const heard: Array<{ at: number; done: number; total: number }> = []
    const run = startOwedSettle(dir, (p) => {
      expect(p).toMatchObject({ phase: 'settle', unit: 'nodes' })
      heard.push({ at: performance.now(), done: p.done ?? -1, total: p.total ?? -1 })
    })
    if (run === null) throw new Error('the turns ended in the first')
    runs.push(run)
    // The first turn's count, before the turns go on.
    expect(heard).toHaveLength(1)
    expect(heard[0]?.done).toBe(1_000)
    const total = heard[0]?.total ?? 0
    expect(total).toBeGreaterThanOrEqual(2_100)
    await run.done
    // None at the last turn, which the open follows at once; each a step up, at least 100 ms after the one before.
    for (const h of heard) {
      expect(h.total).toBe(total)
      expect(h.done).toBeLessThan(total)
    }
    for (const [i, h] of heard.slice(1).entries()) {
      expect(h.done).toBeGreaterThan(heard[i]?.done ?? Infinity)
      expect(h.at - (heard[i]?.at ?? 0)).toBeGreaterThanOrEqual(100)
    }
  })

  it('a relaunch owing a turn or less opens in one go', OWING, () => {
    owe(900)
    const statuses: WorkspaceStatus[] = []
    const s = sessionOn(undefined, statuses)
    s.open(status())
    expect(s.getStatus().status).toBe('ready')
    expect(statuses.map((st) => st.status)).not.toContain('opening')
    expect(count(s, 'fields_owed')).toBe(0)
  })

  it('a switch during the turns stops them and lets the lock go; the next open settles the rest', OWING, async () => {
    owe(1_100)
    const other = join(root, 'other')
    mkdirSync(other, { recursive: true })
    writeFolderText(other, ORG)
    const s = sessionOn(undefined, [])
    s.open(status())
    expect(s.getStatus().status).toBe('opening')
    s.open(status(other))
    await ready(s)
    expect(s.getStatus().dir).toBe(other)
    // The first workspace's lock went with its turns: it opens elsewhere.
    const second = sessionOn(undefined, [], join(root, 'app'))
    second.open(status())
    await ready(second)
    expect(count(second, 'fields_owed')).toBe(0)
  })

  it('the last turn and the open after it are two tasks: the window can be answered between them', OWING, async () => {
    owe(2_100)
    const dir = workspaceIndexDir(join(root, 'app'), folder)
    const run = startOwedSettle(dir)
    if (run === null) throw new Error('the turns ended in the first')
    runs.push(run)
    let settled = false
    void run.done.then(() => {
      settled = true
    })
    // A task each turn of the event loop, after the turns' own: it looks at the log from a connection of its own.
    const look = new Sqlite(join(dir, DB_FILENAME), { readonly: true })
    looks.push(look)
    const seen: string[] = []
    try {
      await new Promise<void>((resolve) => {
        const tick = () => {
          // Closed by afterEach when the case timed out: the look ends with it.
          if (!look.open) return
          const left = look.prepare("SELECT COUNT(*) FROM fields_owed WHERE kind = 'b'").pluck().get() as number
          seen.push(`${left === 0 ? 'empty' : 'owing'} ${settled ? 'settled' : 'running'}`)
          if (settled) resolve()
          else setImmediate(tick)
        }
        setImmediate(tick)
      })
    } finally {
      look.close()
    }
    // A task ran after the last turn emptied the log and before the turns answered.
    expect(seen).toContain('empty running')
    expect(seen.at(-1)).toBe('empty settled')
  })

  it('owedWaiting reads the log alone', () => {
    const dir = join(root, 'index')
    const db = openDatabase(dir)
    const log = (kind: string, n: number) => {
      const insert = db.prepare('INSERT INTO fields_owed (kind, id) VALUES (?, ?)')
      for (let i = 0; i < n; i++) insert.run(kind, `${kind}-${String(i)}`)
    }
    const reset = () => db.prepare('DELETE FROM fields_owed').run()
    try {
      reset()
      expect(owedWaiting(dir)).toBe(false)
      log('b', 1_001)
      expect(owedWaiting(dir)).toBe(true)
      reset()
      log('b', 1_000)
      expect(owedWaiting(dir)).toBe(false)
      reset()
      log('t', 1)
      expect(owedWaiting(dir)).toBe(true)
      reset()
      log('all', 1)
      log('b', 5_000)
      expect(owedWaiting(dir)).toBe(false)
    } finally {
      db.close()
    }
    expect(owedWaiting(join(root, 'no-index'))).toBe(false)
    // The session's own index folder, before any open.
    expect(owedWaiting(workspaceIndexDir(join(root, 'app'), folder))).toBe(false)
  })
})

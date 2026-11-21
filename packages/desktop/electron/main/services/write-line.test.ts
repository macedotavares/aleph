// A large write of your own in slices (EA15b part 3,
// docs/plans/ea15-the-budgets.md, `write-line.ts`): one transaction held
// open across ticks, the event loop turning between its slices, every other
// call waiting its turn behind it, and the index left as the same write in
// one go leaves it. A write refused rolls back whole; a quit ends it in one
// task; inside a transaction it runs in one go; and it waits for the session
// to be ready.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { generateNKeysBetween, newBlockId, type LongWriteProgress, type OutlineEdit, type OutlineOp } from '@aleph/shared'
import { DB_FILENAME, openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { settleDayRows } from './day-rows.js'
import { applyOutlineEdit, outlineEditSteps } from './outline-edit.js'
import { WriteLine, runSteps, type WriteLineHooks, type WriteSteps } from './write-line.js'

const STAMP = '[2026-11-01 Sun 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const OTHER = 'ee000000-0000-4000-a000-0000000000f1'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer(HOME)}*** Another row\n${drawer(OTHER)}` +
  `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}`

/** Every table of the index, each row as JSON, in a stable order: what a write leaves. */
function tables(db: Database): Record<string, string[]> {
  settleDayRows(db)
  const all = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string; sql: string }>
  const virtual = all.filter((t) => t.sql.startsWith('CREATE VIRTUAL')).map((t) => t.name)
  const out: Record<string, string[]> = {}
  for (const { name } of all) {
    // A full-text index keeps its rows in tables of its own, whose layout follows the order of its writes.
    if (virtual.some((v) => name === v || name.startsWith(`${v}_`))) continue
    out[name] = (db.prepare(`SELECT * FROM "${name}"`).all() as object[]).map((r) => JSON.stringify(r)).sort()
  }
  for (const name of virtual) out[name] = (db.prepare(`SELECT rowid, * FROM "${name}"`).all() as object[]).map((r) => JSON.stringify(r)).sort()
  return out
}

interface Opened {
  ctx: Ctx
  db: Database
}

const dirs: string[] = []
const open: Database[] = []

/** An index loaded from `source`, closed and removed after the test. */
function index(source = SOURCE): Opened {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-write-line-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  open.push(db)
  loadWorkspace(db, source)
  return { db, ctx: { db, requestOrgSync: () => {} } }
}

/** A second index holding what `of` holds now, row for row: the twin a write in one go is made on. */
function twinOf(of: Opened): Opened {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-write-line-'))
  dirs.push(dir)
  of.db.exec(`VACUUM INTO '${join(dir, DB_FILENAME)}'`)
  const db = openDatabase(dir)
  open.push(db)
  return { db, ctx: { db, requestOrgSync: () => {} } }
}

beforeEach(() => {
  // One clock for a write and its twin: a row's times are the call's.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 21, 9, 0, 0))
})

afterEach(() => {
  vi.useRealTimers()
  for (const db of open.splice(0)) if (db.open) db.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** What a session does around a large write, counted. */
function hooked(over: Partial<WriteLineHooks> = {}) {
  const seen = { begun: 0, ended: [] as boolean[], changed: 0, progress: [] as LongWriteProgress[], ready: true }
  const hooks: WriteLineHooks = {
    ready: () => seen.ready,
    begin: () => void seen.begun++,
    end: (committed) => void seen.ended.push(committed),
    changed: () => void seen.changed++,
    progress: (p) => void seen.progress.push(p),
    ...over,
  }
  return { seen, hooks }
}

const plain = <R,>(fn: () => R): R => fn()

/** `n` rows to make under Home at the key, after `after`: an edit of `n` creates. */
function making(n: number, after = 'a5'): OutlineEdit & { rows: Array<{ blockId: string; placementId: string; position: string }> } {
  const at = Date.now()
  const rows = generateNKeysBetween(after, null, n).map((position, i) => ({ blockId: newBlockId(at + i), placementId: randomUUID(), position }))
  const ops: OutlineOp[] = rows.map((r, i) => ({ kind: 'create', ...r, parentId: HOME, content: `pasted row ${i + 1}`, at, task: null }))
  return { ops, rows }
}

const underHome = (db: Database) => db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(HOME) as number

describe('a large write in slices', () => {
  it('lets the event loop turn between its slices, and leaves the index the call in one go leaves', async () => {
    const sliced = index()
    const twin = twinOf(sliced)
    expect(tables(twin.db)).toEqual(tables(sliced.db))
    const edit = making(300)
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    // Something else the process does meanwhile: a turn of the loop each.
    let turns = 0
    let counting = true
    const count = (): void => {
      if (!counting) return
      turns++
      setImmediate(count)
    }
    setImmediate(count)
    const answer = line.long(sliced.db, outlineEditSteps(sliced.ctx, edit), plain)
    // The first slice ran in the call's own task, inside the transaction it holds open.
    expect(sliced.db.inTransaction).toBe(true)
    expect(line.busy).toBe(true)
    const got = await answer
    counting = false
    expect(sliced.db.inTransaction).toBe(false)
    expect(line.busy).toBe(false)
    expect(turns).toBeGreaterThan(250)
    expect(got).toEqual(applyOutlineEdit(twin.ctx, edit))
    expect(underHome(sliced.db)).toBe(301)
    expect(tables(sliced.db)).toEqual(tables(twin.db))
    // One begin and one end, a change set a slice (a step each, and the one that finds no step left), and the last word on its progress.
    expect(seen.begun).toBe(1)
    expect(seen.ended).toEqual([true])
    expect(seen.changed).toBe(301)
    expect(seen.progress.at(-1)).toEqual({ id: 1, kind: 'add', done: 300, total: 300, ended: true })
  })

  it('reports how far it has got while it runs, and its end once', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0, pauseMs: 40 })
    await line.long(db, outlineEditSteps(ctx, making(8)), plain)
    const midway = seen.progress.filter((p) => !p.ended)
    expect(midway.length).toBeGreaterThan(0)
    for (const p of midway) expect(p.done > 0 && p.done < 8 && p.total === 8 && p.kind === 'add').toBe(true)
    expect(midway.map((p) => p.done)).toEqual([...midway.map((p) => p.done)].sort((a, b) => a - b))
    expect(seen.progress.filter((p) => p.ended)).toEqual([{ id: 1, kind: 'add', done: 8, total: 8, ended: true }])
  })

  it('makes every call wait its turn, in the order made, a second large write among them', async () => {
    const { db, ctx } = index()
    const { hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const order: string[] = []
    const first = making(120)
    const second = making(120, first.rows.at(-1)!.position)
    // Each read says how many rows it found: a call answered in the middle of a write would find some of its rows.
    const reads = (name: string) => () => void order.push(`${name}: ${underHome(db)}`)
    const done = line.long(db, outlineEditSteps(ctx, first), plain).then(() => void order.push('first written'))
    const a = line.turn(reads('a'))
    const b = line.turn(() => line.long(db, outlineEditSteps(ctx, second), plain).then(() => void order.push('second written')))
    const c = line.turn(reads('c'))
    expect(a).toBeInstanceOf(Promise)
    expect(order).toEqual([])
    await Promise.all([done, a, b, c])
    expect(order).toEqual(['first written', 'a: 121', 'second written', 'c: 241'])
    // With nothing running, a call runs at once.
    expect(line.turn(() => 7)).toBe(7)
  })

  it('rolls back whole when a step throws: every table as before, the call refused, and the line moves on', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const before = tables(db)
    const edit = making(300)
    // Its 200th op names a row that isn't there.
    edit.ops[199] = { kind: 'trash', blockId: newBlockId(), placementId: randomUUID(), parentId: HOME }
    const answer = line.long(db, outlineEditSteps(ctx, edit), plain)
    const after = line.turn(() => underHome(db))
    await expect(answer).rejects.toThrow(/The row moved since the edit was made/)
    expect(db.inTransaction).toBe(false)
    expect(tables(db)).toEqual(before)
    expect(seen.ended).toEqual([false])
    expect(seen.progress.at(-1)).toMatchObject({ ended: true, done: 199, total: 300 })
    // The call that waited runs on, and reads the index as it was.
    expect(await after).toBe(1)
    expect(line.busy).toBe(false)
  })

  it('finish() ends it in the same task, with every call that waited, and its promise resolves', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const first = making(150)
    const second = making(150, first.rows.at(-1)!.position)
    const answer = line.long(db, outlineEditSteps(ctx, first), plain)
    const read = line.turn(() => underHome(db))
    const next = line.turn(() => line.long(db, outlineEditSteps(ctx, second), plain))
    expect(underHome(db)).toBe(2)
    line.finish()
    // All of it, now: the write that ran, the read behind it, and the large write behind that.
    expect(db.inTransaction).toBe(false)
    expect(line.busy).toBe(false)
    expect(underHome(db)).toBe(301)
    expect(seen.ended).toEqual([true, true])
    expect((await answer).receipts).toHaveLength(150)
    expect(await read).toBe(151)
    expect((await next).receipts).toHaveLength(150)
  })

  it('runs in one go inside a transaction already open', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    let answer: Promise<unknown> | undefined
    db.transaction(() => {
      answer = line.long(db, outlineEditSteps(ctx, making(120)), plain)
      expect(underHome(db)).toBe(121)
    })()
    expect(seen.begun).toBe(0)
    expect(line.busy).toBe(false)
    await expect(answer).resolves.toMatchObject({ receipts: { length: 120 } })
  })

  it('starts nothing while the session is not ready, and starts at resume()', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    seen.ready = false
    const answer = line.long(db, outlineEditSteps(ctx, making(120)), plain)
    const behind = line.turn(() => underHome(db))
    await new Promise((resolve) => setImmediate(resolve))
    expect(seen.begun).toBe(0)
    expect(db.inTransaction).toBe(false)
    expect(underHome(db)).toBe(1)
    expect(line.busy).toBe(true)
    // Asked while it still isn't: nothing.
    line.resume()
    expect(seen.begun).toBe(0)
    seen.ready = true
    line.resume()
    expect(seen.begun).toBe(1)
    expect(db.inTransaction).toBe(true)
    await answer
    expect(await behind).toBe(121)
  })

  it('drives a write in one go to the same end: runSteps', () => {
    const steps: WriteSteps<string> = {
      kind: 'change',
      total: 3,
      steps: (function* () {
        yield 1
        yield 2
        yield 3
        return 'done'
      })(),
    }
    expect(runSteps(steps.steps)).toBe('done')
  })
})

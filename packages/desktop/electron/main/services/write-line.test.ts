// A large write of your own in slices (EA15b part 3,
// docs/plans/ea15-the-budgets.md, `write-line.ts`): one transaction held
// open across ticks, the event loop turning between its slices, every other
// call waiting its turn behind it, and the index left as the same write in
// one go leaves it. A write refused rolls back whole; a quit ends it in one
// task; inside a transaction it runs in one go; and it waits for the session
// to be ready.
//
// Each service written as steps has a twin: the call in one go on one index,
// its steps through a line on a copy of it, a slice a step, with what a
// session settles after each slice. Every table reads the same after both,
// and so does each answer.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import BetterSqlite, { type Database } from 'better-sqlite3'
import { generateNKeysBetween, isLongWriteCancelled, LONG_WRITE_CANCELLED, newBlockId, present, type LongWriteProgress, type OutlineEdit, type OutlineOp, type PasteRowsRequest } from '@aleph/shared'
import { DB_FILENAME, WAL_AUTOCHECKPOINT, openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { deleteTag, deleteTagSteps } from './tag-edits.js'
import type { Ctx, WriteSteps, WriteWait } from './context.js'
import { settleDayRows } from './day-rows.js'
import { deleteRenderings, deleteRenderingsSteps } from './delete-rendering.js'
import { settleCounts } from './kept-counts.js'
import { applyOutlineEdit, outlineEditSteps } from './outline-edit.js'
import {
  duplicateRows,
  duplicateRowsSteps,
  pasteRows,
  pasteRowsSteps,
  pasteSize,
  redoPasteRows,
  redoPasteRowsSteps,
  undoPasteRows,
  undoPasteRowsSteps,
} from './paste-rows.js'
import { copyRows } from './rows-clipboard.js'
import { setTagExtends } from './tag-extends.js'
import { forgetTagLineage, lineageOf } from './tag-lineage.js'
import { isHeld, keptTaking, markTaking, refusedTaking } from './take-away.js'
import { setTagTask, undoTagTask, undoTagTaskSteps } from './tag-tasks.js'
import { TrashHeldWatch } from './trash-held.js'
import { restoreBlocks, restoreBlocksSteps, trashBlocks, trashBlocksSteps } from './trash.js'
import { everyTable, fixClockAndDrawBytes } from '../../../test-support/twin-writes.js'
import { WriteLine, runSteps, type WriteLineHooks } from './write-line.js'

// The ids a write makes are drawn in the same order on a twin: one counter
// behind both makers, set to the same number before each of the two runs.
const drawn = vi.hoisted(() => ({ n: 0 }))
vi.mock('node:crypto', async (original) => (await import('../../../test-support/twin-writes.js')).withDrawnIds(await original<typeof import('node:crypto')>(), drawn))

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
  settleCounts(db)
  return everyTable(db)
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
  return { db, ctx: sessionCtx(db) }
}

/** The index as a session holds it: the trash's held rows settled at each write's signal. */
function sessionCtx(db: Database): Ctx {
  const trashHeld = new TrashHeldWatch(db)
  trashHeld.install()
  return { db, requestOrgSync: () => { trashHeld.settle() } }
}

/** A second index holding what `of` holds now, row for row: the twin a write in one go is made on. */
function twinOf(of: Opened): Opened {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-write-line-'))
  dirs.push(dir)
  of.db.exec(`VACUUM INTO '${join(dir, DB_FILENAME)}'`)
  const db = openDatabase(dir)
  open.push(db)
  return { db, ctx: sessionCtx(db) }
}

beforeEach(() => {
  // One clock for a write and its twin: a row's times are the call's.
  fixClockAndDrawBytes(drawn)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const db of open.splice(0)) if (db.open) db.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** What a session does around a large write, counted. */
function hooked(over: Partial<WriteLineHooks> = {}) {
  const seen = { begun: 0, ended: [] as boolean[], changed: 0, progress: [] as LongWriteProgress[], ready: true }
  const hooks: WriteLineHooks = {
    ready: () => seen.ready,
    begin: () => { seen.begun++ },
    end: (committed) => void seen.ended.push(committed),
    changed: () => { seen.changed++ },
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
    expect(seen.progress.at(-1)).toEqual({ id: 1, kind: 'add', done: 300, total: 300, ended: true, cancellable: false, blocking: true, outcome: 'done' })
  })

  it('takes its word from what most of its ops do: a paste where the caret is, a text and a row a line after it, adds', () => {
    const { ctx } = index()
    const at = Date.now()
    const pasted = making(59)
    const first: OutlineOp = { kind: 'text', blockId: OTHER, content: 'pasted row 0', before: 'Another row', at }
    expect(outlineEditSteps(ctx, { ops: [first, ...pasted.ops] }).kind).toBe('add')
    // Its undo takes the rows away, then writes the text back: a delete.
    const taken: OutlineOp[] = pasted.rows.map((r) => ({ kind: 'trash', blockId: r.blockId, placementId: r.placementId, parentId: HOME, made: true }))
    expect(outlineEditSteps(ctx, { ops: [...taken, { ...first, content: 'Another row', before: 'pasted row 0' }] }).kind).toBe('delete')
    // The earlier kind at a tie, and a change for an edit of none of the four.
    expect(outlineEditSteps(ctx, { ops: [first, present(pasted.ops[0])] }).kind).toBe('change')
    expect(outlineEditSteps(ctx, { ops: [first] }).kind).toBe('change')
    expect(outlineEditSteps(ctx, { ops: [] }).kind).toBe('change')
  })

  it('reports how far it has got while it runs, and its end once', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0, pauseMs: 40 })
    await line.long(db, outlineEditSteps(ctx, making(8)), plain)
    const running = seen.progress.filter((p) => !p.ended)
    // Its last word before the end is its count at its total, at once, with no cancel from there (EA15d part 4).
    expect(running.at(-1)).toEqual({ id: 1, kind: 'add', done: 8, total: 8, ended: false, cancellable: false, blocking: true })
    const midway = running.slice(0, -1)
    expect(midway.length).toBeGreaterThan(0)
    for (const p of midway) expect(p.done > 0 && p.done < 8 && p.total === 8 && p.kind === 'add' && p.cancellable).toBe(true)
    expect(midway.map((p) => p.done)).toEqual([...midway.map((p) => p.done)].sort((a, b) => a - b))
    expect(seen.progress.filter((p) => p.ended)).toEqual([{ id: 1, kind: 'add', done: 8, total: 8, ended: true, cancellable: false, blocking: true, outcome: 'done' }])
  })

  it('makes every call wait its turn, in the order made, a second large write among them', async () => {
    const { db, ctx } = index()
    const { hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const order: string[] = []
    const first = making(120)
    const second = making(120, present(first.rows.at(-1)).position)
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
    // It ends failed, for the window's line to say what didn't happen (EA15d).
    expect(seen.progress.at(-1)).toMatchObject({ ended: true, outcome: 'failed', done: 199, total: 300 })
    // The call that waited runs on, and reads the index as it was.
    expect(await after).toBe(1)
    expect(line.busy).toBe(false)
  })

  // Cancel (EA15d part 4, docs/plans/ea15d-waiting-screens.md, §4.2): from
  // the first slice to the last, the write rolls back as a refused one does.
  // Here the cancel comes as a slice's change set is told, the turn between
  // two slices where the window's call lands.
  it('a cancel at its first slice, a middle one and its last rolls everything back: every table as before, the call refused as cancelled, and the line moves on', async () => {
    for (const at of [1, 150, 300, 301]) {
      const { db, ctx } = index()
      const before = tables(db)
      let line: WriteLine | null = null
      let taken: boolean | null = null
      const { seen, hooks } = hooked({
        // The 301st slice finds the steps ended: it writes nothing, and its cancel still holds.
        changed: () => {
          seen.changed++
          if (seen.changed === at) taken = line?.cancel(1) ?? null
        },
      })
      line = new WriteLine(hooks, { sliceMs: 0 })
      const answer = line.long(db, outlineEditSteps(ctx, making(300)), plain)
      const after = line.turn(() => underHome(db))
      await expect(answer).rejects.toThrow(LONG_WRITE_CANCELLED)
      expect(taken).toBe(true)
      expect(isLongWriteCancelled(await answer.catch((err: unknown) => err))).toBe(true)
      // No slice ran after the one that took it.
      expect(seen.changed).toBe(at)
      expect(db.inTransaction).toBe(false)
      expect(tables(db)).toEqual(before)
      expect(seen.ended).toEqual([false])
      // It ends cancelled, and the window takes no cancel from its end.
      expect(seen.progress.at(-1)).toMatchObject({ id: 1, ended: true, outcome: 'cancelled', cancellable: false, total: 300 })
      // Every report before its end offered the cancel.
      for (const p of seen.progress.slice(0, -1)) expect(p.cancellable).toBe(true)
      expect(await after).toBe(1)
      expect(line.busy).toBe(false)
      // A second cancel of the same write, ended, does nothing.
      expect(line.cancel(1)).toBe(false)
    }
  })

  it('a cancel once the last slice ran does nothing: the commit and the save take none, and the write lands whole', async () => {
    const { db, ctx } = index()
    let line: WriteLine | null = null
    const refused: Array<boolean | null> = []
    const { seen, hooks } = hooked({
      progress: (p) => {
        seen.progress.push(p)
        // Its count at its total, before the commit: the cancel comes too late.
        if (!p.ended && p.done === p.total) refused.push(line?.cancel(p.id) ?? null)
      },
    })
    line = new WriteLine(hooks, { sliceMs: 0 })
    const answer = line.long(db, outlineEditSteps(ctx, making(150)), plain)
    expect((await answer).receipts).toHaveLength(150)
    expect(refused).toEqual([false])
    expect(underHome(db)).toBe(151)
    expect(seen.ended).toEqual([true])
    expect(seen.progress.at(-1)).toMatchObject({ ended: true, outcome: 'done' })
  })

  // docs/plans/shared-node.md, step 6: nobody here asked for a joined node's rows at that moment, and rolled back they would only land again.
  // docs/plans/kept-copy.md: the copy kept of a node no longer shared is the same, and the next look at the shared nodes would start it again.
  it.each(['join', 'keep'] as const)("takes no cancel for a %s write, which blocks the window as a write of your own does", async (kind) => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const joined = line.long(db, { ...outlineEditSteps(ctx, making(120)), kind }, plain)
    expect(db.inTransaction).toBe(true)
    // The line's first write is this one.
    expect(line.cancel(1)).toBe(false)
    await joined
    expect(new Set(seen.progress.map((p) => p.id))).toEqual(new Set([1]))
    expect(underHome(db)).toBe(121)
    expect(seen.progress.every((p) => p.kind === kind && !p.cancellable && p.blocking)).toBe(true)
    expect(seen.progress.at(-1)).toMatchObject({ ended: true, outcome: 'done' })
  })

  it("takes no cancel for a reload from outside, another write's number, or a write that waits to start", async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    // A reload from outside: its files changed already, whether it reads or writes.
    const held = line.reserve('outside')
    expect(line.cancel(held.id)).toBe(false)
    const outside = line.long(db, { ...outlineEditSteps(ctx, making(120)), kind: 'outside', id: held.id }, plain)
    expect(db.inTransaction).toBe(true)
    expect(line.cancel(held.id)).toBe(false)
    await outside
    held.release()
    expect(seen.progress.filter((p) => p.kind === 'outside').every((p) => !p.cancellable)).toBe(true)
    expect(underHome(db)).toBe(121)
    await new Promise((resolve) => setImmediate(resolve))
    // A write held for the session: nothing to cancel yet.
    seen.ready = false
    const waiting = line.long(db, outlineEditSteps(ctx, making(120, 'a6')), plain)
    expect(line.cancel(held.id + 1)).toBe(false)
    seen.ready = true
    line.resume()
    // Running: another write's number is refused, its own taken.
    expect(line.cancel(held.id + 2)).toBe(false)
    expect(line.cancel(held.id + 1)).toBe(true)
    await expect(waiting).rejects.toThrow(LONG_WRITE_CANCELLED)
    expect(underHome(db)).toBe(121)
    // No write runs: none to cancel.
    expect(line.cancel(held.id + 1)).toBe(false)
  })

  it('finish() ends it in the same task, with every call that waited, and its promise resolves', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const first = making(150)
    const second = making(150, present(first.rows.at(-1)).position)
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

  // A reload from outside that goes in turns holds the line from its first
  // turn to its landing (EA15b part 4b, step 7): nothing else writes the
  // index between two of its tries, and the window hears of it before it
  // has a count.
  it("a line held for a reload's turns makes every call wait, and a write under it takes its id", async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const turned = () => new Promise<void>((resolve) => setImmediate(resolve))
    const held = line.reserve('outside')
    expect(line.busy).toBe(true)
    const order: string[] = []
    const waited = line.turn(() => void order.push(`a call: ${underHome(db)}`))
    expect(waited).toBeInstanceOf(Promise)
    await held.pause()
    await held.pause()
    await turned()
    // The event loop turned, and the call has not run: nothing reads or writes between two turns.
    expect(order).toEqual([])
    expect(db.inTransaction).toBe(false)
    // The window heard of it, with no count yet, once: a report every 100 ms at most.
    expect(seen.progress).toEqual([{ id: held.id, kind: 'outside', done: 0, total: 0, ended: false, cancellable: false, blocking: true }])
    // A write under the reservation starts at once, in its caller's task, and reports under its id.
    const answer = line.long(db, { ...outlineEditSteps(ctx, making(120)), id: held.id }, plain)
    expect(db.inTransaction).toBe(true)
    await answer
    expect(seen.begun).toBe(1)
    expect(seen.ended).toEqual([true])
    expect(seen.progress.at(-1)).toEqual({ id: held.id, kind: 'add', done: 120, total: 120, ended: true, cancellable: false, blocking: true, outcome: 'done' })
    // The line is held still: the call waits on, past the write's end.
    await turned()
    await turned()
    expect(order).toEqual([])
    expect(line.busy).toBe(true)
    held.release()
    await waited
    // It ran after the release, on the write whole.
    expect(order).toEqual(['a call: 121'])
    expect(line.busy).toBe(false)
    // The write told its own end: the release tells none, and a second release does nothing.
    held.release()
    expect(seen.progress.filter((p) => p.ended)).toHaveLength(1)

    // A reservation no write ended tells its end itself, and the next write takes a number of its own.
    const second = line.reserve('outside')
    expect(second.id).toBeGreaterThan(held.id)
    await second.pause()
    second.release()
    expect(seen.progress.at(-1)).toEqual({ id: second.id, kind: 'outside', done: 0, total: 0, ended: true, cancellable: false, blocking: true, outcome: 'done' })
    await turned()
    expect(line.busy).toBe(false)
    expect(line.turn(() => 7)).toBe(7)

    // finish() during a reservation runs the calls that waited, in its own task.
    const third = line.reserve('outside')
    let ran = false
    const late = line.turn(() => {
      ran = true
      return underHome(db)
    })
    expect(ran).toBe(false)
    line.finish()
    expect(ran).toBe(true)
    expect(await late).toBe(121)
    third.release()
    await turned()
    expect(line.busy).toBe(false)
  })

  // The commit leaves the last slice's task, and the WAL's checkpoint the
  // commit's (EA15b part 4b, E44): the event loop turns before each.
  it('the commit and the checkpoint are tasks of their own', async () => {
    const { db, ctx } = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const rows = 8
    // A chain of the test's own, a link each turn of the loop.
    let pending = true
    /** Turns between the last slice's change set and the write's end. */
    let beforeEnd = 0
    /** Turns with the transaction closed and the call still unanswered. */
    let beforeAnswer = 0
    const count = (): void => {
      if (!pending) return
      // A step a slice, and the slice that finds no step left: `rows + 1` change sets.
      if (seen.changed === rows + 1 && seen.ended.length === 0) beforeEnd++
      if (!db.inTransaction) beforeAnswer++
      setImmediate(count)
    }
    setImmediate(count)
    const answer = line.long(db, outlineEditSteps(ctx, making(rows)), plain).then((a) => {
      pending = false
      return a
    })
    expect(db.inTransaction).toBe(true)
    expect((await answer).receipts).toHaveLength(rows)
    expect(seen.changed).toBe(rows + 1)
    expect(seen.ended).toEqual([true])
    expect(beforeEnd).toBeGreaterThanOrEqual(1)
    expect(beforeAnswer).toBeGreaterThanOrEqual(1)
    // The line was held through the checkpoint: free once the call is answered.
    expect(line.busy).toBe(false)
    expect(underHome(db)).toBe(rows + 1)
  })

  it('the checkpoint is put back after a large write', async () => {
    const { db, ctx } = index()
    const { hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const auto = () => db.pragma('wal_autocheckpoint', { simple: true })
    expect(auto()).toBe(WAL_AUTOCHECKPOINT)
    expect(WAL_AUTOCHECKPOINT).toBe(1000)
    // One that commits.
    const first = making(30)
    await line.long(db, outlineEditSteps(ctx, first), plain)
    expect(underHome(db)).toBe(31)
    expect(auto()).toBe(1000)
    // One that rolls back at a step.
    const refused = making(30, present(first.rows.at(-1)).position)
    refused.ops[19] = { kind: 'trash', blockId: newBlockId(), placementId: randomUUID(), parentId: HOME }
    await expect(line.long(db, outlineEditSteps(ctx, refused), plain)).rejects.toThrow(/The row moved since the edit was made/)
    expect(underHome(db)).toBe(31)
    expect(auto()).toBe(1000)
    // One whose commit is refused, after the checkpoint was turned off for it.
    const exec = db.exec.bind(db)
    const refusing = vi.spyOn(db, 'exec').mockImplementation((sql: string) => {
      if (sql === 'COMMIT') throw new Error('the commit was refused')
      return exec(sql)
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(line.long(db, outlineEditSteps(ctx, making(30, present(first.rows.at(-1)).position)), plain)).rejects.toThrow('the commit was refused')
    refusing.mockRestore()
    expect(db.inTransaction).toBe(false)
    expect(underHome(db)).toBe(31)
    expect(auto()).toBe(1000)
    // And one a quit finishes, every task of it in one.
    const answer = line.long(db, outlineEditSteps(ctx, making(30, present(first.rows.at(-1)).position)), plain)
    expect(db.inTransaction).toBe(true)
    line.finish()
    expect(db.inTransaction).toBe(false)
    expect(auto()).toBe(1000)
    expect((await answer).receipts).toHaveLength(30)
    expect(underHome(db)).toBe(61)
  })

  it('a checkpoint off this process: the call answered and the line free before it ends, no commit checkpointing until every one out has ended (EA15b part 16)', async () => {
    const { db, ctx } = index()
    // The save thread's connection, a second one to the same file.
    const thread = new BetterSqlite(db.name)
    open.push(thread)
    const releases: Array<() => void> = []
    const { hooks } = hooked({
      checkpoint: () =>
        new Promise((resolve) =>
          releases.push(() => {
            const [row] = thread.pragma('wal_checkpoint(PASSIVE)') as Array<{ log: number; checkpointed: number }>
            resolve({ log: present(row).log, copied: present(row).checkpointed })
          }),
        ),
    })
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const auto = () => db.pragma('wal_autocheckpoint', { simple: true })
    const first = making(30)
    expect((await line.long(db, outlineEditSteps(ctx, first), plain)).receipts).toHaveLength(30)
    // Answered, and the line free, with the checkpoint out.
    expect(releases).toHaveLength(1)
    expect(line.busy).toBe(false)
    expect(auto()).toBe(0)
    // A second large write meanwhile: its checkpoint out too.
    await line.long(db, outlineEditSteps(ctx, making(30, present(first.rows.at(-1)).position)), plain)
    expect(releases).toHaveLength(2)
    present(releases[0])()
    await new Promise((resolve) => setImmediate(resolve))
    expect(auto()).toBe(0)
    present(releases[1])()
    await new Promise((resolve) => setImmediate(resolve))
    expect(auto()).toBe(WAL_AUTOCHECKPOINT)
    expect(underHome(db)).toBe(61)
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

  // A step's throw went to the answer's promise, and the transaction around it committed the steps before it: a
  // refused write half kept (backlog #1346).
  it('a step that throws inside a transaction already open rolls the transaction back', async () => {
    const { db, ctx } = index()
    const { hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    let answer: Promise<unknown> | undefined
    const outer = () => {
      db.transaction(() => {
        answer = line.long(db, refused(outlineEditSteps(ctx, making(120)), 60), plain)
      })()
    }
    try {
      expect(outer).toThrow('refused')
      expect(underHome(db)).toBe(1)
      expect(db.inTransaction).toBe(false)
    } finally {
      await answer?.catch(() => undefined)
    }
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

// --- each service's steps against its call in one go ---------------------------

const PROJECT = 'ee000000-0000-4000-a000-0000000000a1'
const WORK = 'ee000000-0000-4000-a000-0000000000b1'
const KID = 'ee000000-0000-4000-a000-0000000000b2'
const OTHER_TAG = 'ee000000-0000-4000-a000-0000000000b3'
const row = (i: number) => `ee000000-0000-4000-a001-${i.toString(16).padStart(12, '0')}`
const child = (i: number) => `ee000000-0000-4000-a002-${i.toString(16).padStart(12, '0')}`
const ROWS = 60

/**
 * A project of 60 rows that carry #work, every fifth #other too, every
 * sixth with a row under it that carries #work, every seventh #kid, which
 * extends #work, in place of it. Both #work and #other make their rows
 * tasks, so a row with both keeps its box when #work goes.
 */
function project(): Opened {
  let text =
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${drawer(HOME)}*** Another row\n${drawer(OTHER)}*** Project\n${drawer(PROJECT)}`
  for (let i = 0; i < ROWS; i++) {
    const tags = i % 7 === 3 ? ':kid:' : i % 5 === 0 ? ':work:other:' : ':work:'
    text += `**** Row ${i}  ${tags}\n${drawer(row(i))}`
    if (i % 6 === 0) text += `***** Under row ${i}  :work:\n${drawer(child(i))}`
  }
  text +=
    `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}` +
    `*** work\n${drawer(WORK)}*** kid\n${drawer(KID)}*** other\n${drawer(OTHER_TAG)}` +
    `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}`
  const made = index(text)
  setTagExtends(made.ctx, KID, ['work'])
  setTagTask(made.ctx, WORK, { mode: 'on', fieldId: null, doneId: null, todoId: null })
  setTagTask(made.ctx, OTHER_TAG, { mode: 'on', fieldId: null, doneId: null, todoId: null })
  return made
}

/**
 * `whole` on one index and `steps` through a line on a copy of it, a slice a
 * step, the session's settles after each: the two answers, and every table
 * of the two, which the caller's test holds equal.
 */
async function twins<T>(
  base: Opened,
  whole: (ctx: Ctx) => T,
  steps: (ctx: Ctx) => WriteSteps<T>,
): Promise<{ one: Opened; sliced: Opened; answers: [T, T]; slices: number }> {
  const sliced = twinOf(base)
  const at = drawn.n
  const first = whole(base.ctx)
  let slices = 0
  const line = new WriteLine(
    {
      ready: () => true,
      begin: () => {},
      end: () => {},
      // What a session does with a slice: its save asked for, which settles the trash's held rows, and its change set, which settles the kept counts.
      changed: () => {
        slices++
        sliced.ctx.requestOrgSync()
        settleCounts(sliced.db)
      },
      progress: () => {},
    },
    { sliceMs: 0 },
  )
  drawn.n = at
  const second = await line.long(sliced.db, steps(sliced.ctx), plain)
  return { one: base, sliced, answers: [first, second], slices }
}

/** Holds a twin's two answers and its two indexes equal, and that the steps were many. */
function expectSame<T>(t: { one: Opened; sliced: Opened; answers: [T, T]; slices: number }, least = 10): void {
  expect(t.slices).toBeGreaterThanOrEqual(least)
  expect(t.answers[1]).toEqual(t.answers[0])
  expect(tables(t.sliced.db)).toEqual(tables(t.one.db))
}

const placementOf = (db: Database, blockId: string, parentId: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(blockId, parentId) as string
const trashCount = (db: Database) => db.prepare('SELECT COUNT(*) FROM trash WHERE root_id IS NULL').pluck().get() as number

describe('a service as steps leaves what its call in one go leaves', () => {
  it("a selection's Delete (deleteRenderings), rows under rows deleted before them among them", async () => {
    const base = project()
    // The rows in document order, each row's own before the row under it.
    const ids = (db: Database) =>
      Array.from({ length: 48 }, (_, i) => i).flatMap((i) => [placementOf(db, row(i), PROJECT), ...(i % 6 === 0 ? [placementOf(db, child(i), row(i))] : [])])
    const t = await twins(
      base,
      (ctx) => deleteRenderings(ctx, ids(ctx.db)),
      (ctx) => deleteRenderingsSteps(ctx, ids(ctx.db)),
    )
    expectSame(t, 48)
    // An answer a row, the rows under rows that went before them among them.
    expect(t.answers[0]).toHaveLength(56)
    expect(trashCount(t.one.db)).toBeGreaterThan(40)
  })

  it("its redo and its undo (trashBlocks, restoreBlocks), one that can't go skipped", async () => {
    const base = project()
    const ids = [...Array.from({ length: 50 }, (_, i) => row(i)), 'ee000000-0000-4000-a009-000000000000']
    const trashed = await twins(
      base,
      (ctx) => { trashBlocks(ctx, ids) },
      (ctx) => trashBlocksSteps(ctx, ids),
    )
    expectSame(trashed, 50)
    expect(trashCount(trashed.one.db)).toBe(50)
    // Back again, on the two indexes the trashing left: one more twin, each side from its own.
    const before = drawn.n
    // The one that can't come back is skipped, and printed, on each side.
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      restoreBlocks(trashed.one.ctx, ids)
      drawn.n = before
      const line = new WriteLine(hooked().hooks, { sliceMs: 0 })
      await line.long(trashed.sliced.db, restoreBlocksSteps(trashed.sliced.ctx, ids), plain)
      expect(errors.mock.calls.filter(([what]) => String(what).startsWith('[trash] a block of the batch was skipped'))).toHaveLength(2)
    } finally {
      errors.mockRestore()
    }
    expect(trashCount(trashed.sliced.db)).toBe(0)
    expect(tables(trashed.sliced.db)).toEqual(tables(trashed.one.db))
  })

  it('a tag deleted from the rows that carry it (deleteTag), as the delete ran before it had steps', async () => {
    const base = project()
    // A third index: every pass whole, after the one before it.
    const unchunked = twinOf(base)
    const t = await twins(
      base,
      (ctx) => deleteTag(ctx, 'work'),
      (ctx) => deleteTagSteps(ctx, 'work'),
    )
    expectSame(t)
    const at = drawn.n
    const whole = unchunked.db.transaction(() => runSteps(deleteTagSteps(unchunked.ctx, 'work', Infinity).steps))()
    drawn.n = at
    unchunked.ctx.requestOrgSync()
    expect(whole).toEqual(t.answers[0])
    expect(tables(unchunked.db)).toEqual(tables(t.one.db))
    // What it took: the tag off the 51 rows and the 10 rows under rows that carried it, and
    // the box of each row no other tag makes a task, the rows of the tag that extends it among them.
    const [deleted] = t.answers
    expect(deleted.carriers).toHaveLength(61)
    expect(deleted.tasks.boxes.length).toBeGreaterThan(40)
    expect(deleted.tasks.boxes.length).toBeLessThan(70)
    expect(t.one.db.prepare("SELECT COUNT(*) FROM block_tags WHERE tag = 'work'").pluck().get()).toBe(0)
  })

  it('the boxes a tag gave, given back (undoTagTask)', async () => {
    const base = project()
    // Its tasks turned off: every box only it gave goes, and the undo gives each back.
    const receipt = setTagTask(base.ctx, WORK, null)
    expect(receipt.boxes.length).toBeGreaterThan(40)
    const t = await twins(
      base,
      (ctx) => { undoTagTask(ctx, WORK, receipt) },
      (ctx) => undoTagTaskSteps(ctx, WORK, receipt),
    )
    expect(t.slices).toBeGreaterThan(1)
    expect(tables(t.sliced.db)).toEqual(tables(t.one.db))
    expect(t.one.db.prepare('SELECT COUNT(*) FROM blocks WHERE task_state IS NOT NULL').pluck().get()).toBe(ROWS + 10)
  })

  /** Text from outside Aleph: 60 headings, each third with one under it, tagged with a tag the paste makes new. */
  const pastedText = Array.from({ length: 60 }, (_, i) => `* Pasted ${i}  :fresh:\n${i % 3 === 0 ? `** Under pasted ${i}\n` : ''}`).join('')
  const textPaste: PasteRowsRequest = { target: { kind: 'end', parentId: HOME }, payload: null, text: pastedText, asClones: false }
  /** Aleph's own rows, copied or cut: the first 40 of the project. */
  const copied = (ctx: Ctx, mode: 'copy' | 'cut'): PasteRowsRequest => ({
    target: { kind: 'end', parentId: HOME },
    payload: JSON.stringify(
      copyRows(ctx, { rows: Array.from({ length: 40 }, (_, i) => ({ placementId: placementOf(ctx.db, row(i), PROJECT), blockId: row(i) })), mode }).payload,
    ),
    text: '',
    asClones: false,
  })

  it('a paste of rows (pasteRows): text from outside, and rows of your own copied', async () => {
    const text = await twins(
      project(),
      (ctx) => pasteRows(ctx, textPaste),
      (ctx) => pasteRowsSteps(ctx, textPaste),
    )
    expectSame(text, 60)
    expect(text.answers[0].rows).toHaveLength(60)
    expect(text.answers[0].receipt.tagBlocks).toHaveLength(1)
    expect(pasteSize(textPaste)).toBe(80)

    const own = await twins(
      project(),
      (ctx) => pasteRows(ctx, copied(ctx, 'copy')),
      (ctx) => pasteRowsSteps(ctx, copied(ctx, 'copy')),
    )
    expectSame(own, 40)
    expect(own.answers[0].receipt.created).toHaveLength(40)
    expect(pasteSize(copied(own.one.ctx, 'copy'))).toBe(40)
  })

  it("a paste's undo and its redo (undoPasteRows, redoPasteRows): rows made, and a cut's rows brought back", async () => {
    // Two pastes on each side, made in one go: text, whose rows the paste made, and a cut, whose rows it moved back in.
    const base = project()
    const sliced = twinOf(base)
    const at = drawn.n
    const paste = (ctx: Ctx) => {
      const made = pasteRows(ctx, textPaste).receipt
      const cut = copied(ctx, 'cut')
      trashBlocks(ctx, Array.from({ length: 40 }, (_, i) => row(i)))
      return [made, pasteRows(ctx, cut).receipt] as const
    }
    const one = paste(base.ctx)
    drawn.n = at
    const two = paste(sliced.ctx)
    expect(two).toEqual(one)
    expect(one[1].restored).toHaveLength(40)
    expect(tables(sliced.db)).toEqual(tables(base.db))

    const line = new WriteLine(hooked().hooks, { sliceMs: 0 })
    const sides = async <T,>(whole: (ctx: Ctx) => T, steps: (ctx: Ctx) => WriteSteps<T>): Promise<[T, T]> => {
      const before = drawn.n
      const first = whole(base.ctx)
      drawn.n = before
      const second = await line.long(sliced.db, steps(sliced.ctx), plain)
      expect(second).toEqual(first)
      expect(tables(sliced.db)).toEqual(tables(base.db))
      return [first, second]
    }
    // Undone last paste first, as the window's undo goes; redone in the order made.
    for (const receipt of [one[1], one[0]]) {
      await sides(
        (ctx) => { undoPasteRows(ctx, receipt) },
        (ctx) => undoPasteRowsSteps(ctx, receipt),
      )
    }
    const live = "SELECT COUNT(*) FROM blocks WHERE content LIKE 'Pasted %' AND id NOT IN (SELECT block_id FROM trash)"
    expect(base.db.prepare(live).pluck().get()).toBe(0)
    for (const receipt of [one[0], one[1]]) {
      await sides(
        (ctx) => redoPasteRows(ctx, receipt),
        (ctx) => redoPasteRowsSteps(ctx, receipt),
      )
    }
    expect(base.db.prepare(live).pluck().get()).toBe(60)
  })

  it('Duplicate (duplicateRows), a run of siblings a step', async () => {
    const base = project()
    // Rows of the project by twos, each pair a run of its own, and the rows under some.
    const request = (db: Database) => ({
      rows: [
        ...Array.from({ length: 30 }, (_, i) => ({ placementId: placementOf(db, row(i), PROJECT), blockId: row(i) })).filter((_, i) => i % 3 !== 2),
        ...[0, 6, 12, 18].map((i) => ({ placementId: placementOf(db, child(i), row(i)), blockId: child(i) })),
      ],
    })
    const t = await twins(
      base,
      (ctx) => duplicateRows(ctx, request(ctx.db)),
      (ctx) => duplicateRowsSteps(ctx, request(ctx.db)),
    )
    expectSame(t, 5)
    expect(t.answers[0].rows).toHaveLength(24)
  })

  it('an outline edit of rows made, taken away and brought back (outlineEditSteps)', async () => {
    const base = index()
    const edit = making(120)
    const made = await twins(
      base,
      (ctx) => applyOutlineEdit(ctx, edit),
      (ctx) => outlineEditSteps(ctx, edit),
    )
    expectSame(made, 120)
    const undo: OutlineEdit = { ops: [...edit.rows].reverse().map((r) => ({ kind: 'trash', blockId: r.blockId, placementId: r.placementId, parentId: HOME, made: true })) }
    const redo: OutlineEdit = { ops: edit.rows.map((r) => ({ kind: 'restore', blockId: r.blockId, placementId: r.placementId, parentId: HOME, position: r.position })) }
    const line = new WriteLine(hooked().hooks, { sliceMs: 0 })
    for (const next of [undo, redo]) {
      const before = drawn.n
      const first = applyOutlineEdit(made.one.ctx, next)
      drawn.n = before
      expect(await line.long(made.sliced.db, outlineEditSteps(made.sliced.ctx, next), plain)).toEqual(first)
      expect(tables(made.sliced.db)).toEqual(tables(made.one.db))
    }
    expect(underHome(made.one.db)).toBe(121)
  })
})

// --- what a refused write leaves in memory ----------------------------------------

/** `steps`, refused: at its step `at`, or once every step ran, `before` called first as the step that reads and then fails. */
function refused<T>(steps: WriteSteps<T>, at: number, before: () => void = () => {}): WriteSteps<T> {
  const inner = steps.steps
  function* failing(): Generator<number | WriteWait, T, void> {
    for (let done = 1; ; done++) {
      const r = inner.next()
      if (r.done === true || done === at) {
        before()
        throw new Error('refused')
      }
      yield r.value
    }
  }
  return { ...steps, steps: failing() }
}

/** A line whose end does what the session's does with a write's memory. */
function remembering(db: Database): WriteLine {
  return new WriteLine(
    {
      ready: () => true,
      begin: () => { markTaking(db) },
      end: (committed) => {
        if (committed) { keptTaking(db); return }
        forgetTagLineage(db)
        refusedTaking(db)
      },
      changed: () => {},
      progress: () => {},
    },
    { sliceMs: 0 },
  )
}

describe('a refused large write leaves no memory of what it wrote', () => {
  it("a tag's delete refused after its last step: the tags' lineage reads as a fresh build", async () => {
    const { db, ctx } = project()
    const before = lineageOf(db, 'kid')
    expect(before.map((l) => l.tag).sort()).toEqual(['kid', 'work'])
    // Its last step read the lineage, with #work gone, and then the write was refused.
    let inside: string[] = []
    const answer = remembering(db).long(db, refused(deleteTagSteps(ctx, 'work'), Infinity, () => (inside = lineageOf(db, 'kid').map((l) => l.tag))), plain)
    await expect(answer).rejects.toThrow('refused')
    expect(inside).toEqual(['kid'])
    expect(db.prepare("SELECT COUNT(*) FROM block_tags WHERE tag = 'work'").pluck().get()).toBe(61)
    expect(lineageOf(db, 'kid')).toEqual(before)
  })

  /** Text from outside Aleph: 60 rows the paste makes. */
  const pasted: PasteRowsRequest = { target: { kind: 'end', parentId: HOME }, payload: null, text: Array.from({ length: 60 }, (_, i) => `* Pasted ${i}\n`).join(''), asClones: false }
  const live = (db: Database) =>
    db.prepare("SELECT COUNT(*) FROM blocks WHERE content LIKE 'Pasted %' AND id NOT IN (SELECT block_id FROM trash)").pluck().get() as number

  it("a paste's undo refused, then its redo refused: the rows held for a redo are as before each, and the undo and the redo still go whole", async () => {
    const { db, ctx } = index()
    const { receipt } = pasteRows(ctx, pasted)
    const line = remembering(db)
    // The undo, refused at its 40th row: the 39 rows it took away are in the index again, and none is held.
    await expect(line.long(db, refused(undoPasteRowsSteps(ctx, receipt), 40), plain)).rejects.toThrow('refused')
    expect(live(db)).toBe(60)
    expect(receipt.created.filter((r) => isHeld(db, r.blockId))).toHaveLength(0)
    // So the undo takes every row, and holds each for the redo.
    undoPasteRows(ctx, receipt)
    expect(live(db)).toBe(0)
    expect(receipt.created.filter((r) => isHeld(db, r.blockId))).toHaveLength(60)
    // The redo, refused at its 40th row: the 39 rows it brought back are gone again, and held again.
    await expect(line.long(db, refused(redoPasteRowsSteps(ctx, receipt), 40), plain)).rejects.toThrow('refused')
    expect(live(db)).toBe(0)
    expect(receipt.created.filter((r) => isHeld(db, r.blockId))).toHaveLength(60)
    // So the redo brings back every row.
    redoPasteRows(ctx, receipt)
    expect(live(db)).toBe(60)
    expect(receipt.created.filter((r) => isHeld(db, r.blockId))).toHaveLength(0)
  })
})

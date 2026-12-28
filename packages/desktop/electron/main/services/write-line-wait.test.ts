// A large write that waits for work done off the main process (`WriteWait`,
// `./write-line.ts`; docs/plans/shared-node.md, step 6): the share of a node
// of many rows moves the node's home in slices, then waits while the jobs
// process builds its document, the transaction open and the line held, and
// commits once the job answered. A cancel during the wait, and a quit, roll
// everything back.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { LONG_WRITE_CANCELLED, LONG_WRITE_PROGRESS_MS, type LongWriteProgress } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { WriteSteps, WriteWait } from './context.js'
import { WriteLine, runSteps, type WriteLineHooks } from './write-line.js'

const STAMP = '[2026-11-01 Sun 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ROW = 'ee000000-0000-4000-a000-0000000000f1'
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` + `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** A row\n${drawer(ROW)}`

const dirs: string[] = []
const open: Database[] = []

afterEach(() => {
  for (const db of open.splice(0)) if (db.open) db.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function index(): Database {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-write-wait-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  open.push(db)
  loadWorkspace(db, SOURCE)
  return db
}

function hooked() {
  const seen = { ended: [] as boolean[], changed: 0, progress: [] as LongWriteProgress[] }
  const hooks: WriteLineHooks = {
    ready: () => true,
    begin: () => undefined,
    end: (committed) => void seen.ended.push(committed),
    changed: () => {
      seen.changed++
    },
    progress: (p) => void seen.progress.push(p),
  }
  return { seen, hooks }
}

const plain = <R>(fn: () => R): R => fn()
const textOf = (db: Database): string => db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ROW) as string
const write = (db: Database, text: string): void => void db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(text, ROW)
/** A turn of the event loop, past every task queued before it. */
const turn = (): Promise<void> => new Promise((done) => setTimeout(done, 5))

/** The work a write waits for, settled by the test. */
function work() {
  let settle: (how: 'done' | 'failed') => void = () => undefined
  let tell: (done: number) => void = () => undefined
  const settled = new Promise<void>((resolve, reject) => {
    settle = (how) => {
      if (how === 'done') resolve()
      else reject(new Error('the work failed'))
    }
  })
  const wait: WriteWait = {
    settled,
    told: (count) => {
      tell = count
    },
  }
  return {
    wait,
    settle: (how: 'done' | 'failed' = 'done') => {
      settle(how)
    },
    tell: (done: number) => {
      tell(done)
    },
  }
}

/** A write of 10 that writes the row, waits for `wait`, then writes it again; `after` counts the steps that ran past the wait. */
function waiting(db: Database, wait: WriteWait, ran: { after: number }): WriteSteps<string> {
  function* steps(): Generator<number | WriteWait, string, void> {
    write(db, 'before the wait')
    yield 1
    yield wait
    ran.after++
    write(db, 'after the wait')
    yield 9
    return 'landed'
  }
  return { kind: 'share', total: 10, steps: steps() }
}

describe('a large write that waits for work done elsewhere', () => {
  it('holds its transaction and the line through the wait, tells the count the work tells, and lands once the work settled', async () => {
    const db = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const job = work()
    const ran = { after: 0 }
    const answer = line.long(db, waiting(db, job.wait, ran), plain)
    const behind = line.turn(() => textOf(db))
    await turn()
    await turn()
    // The slices before the wait ran, and nothing since: the transaction is open, the line held, the call behind it waiting.
    expect(ran.after).toBe(0)
    expect(db.inTransaction).toBe(true)
    expect(textOf(db)).toBe('before the wait')
    expect(line.busy).toBe(true)
    const slices = seen.changed
    await turn()
    expect(seen.changed).toBe(slices)
    // The work's count is the write's, heard by the windows no more often than a slice's, and it can be cancelled meanwhile.
    await new Promise((done) => setTimeout(done, LONG_WRITE_PROGRESS_MS + 20))
    job.tell(6)
    expect(seen.progress.at(-1)).toMatchObject({ kind: 'share', done: 6, total: 10, ended: false, cancellable: true, blocking: true })
    job.settle()
    expect(await answer).toBe('landed')
    expect(ran.after).toBe(1)
    expect(db.inTransaction).toBe(false)
    expect(seen.ended).toEqual([true])
    expect(await behind).toBe('after the wait')
    expect(seen.progress.at(-1)).toMatchObject({ ended: true, outcome: 'done', total: 10 })
    // A word from the work after its write ended tells nothing.
    const told = seen.progress.length
    job.tell(7)
    expect(seen.progress).toHaveLength(told)
  })

  it('a cancel during the wait rolls everything back at once, and the step after the wait never runs', async () => {
    const db = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const job = work()
    const ran = { after: 0 }
    const answer = line.long(db, waiting(db, job.wait, ran), plain)
    const refused = answer.catch((err: unknown) => err)
    const behind = line.turn(() => textOf(db))
    await turn()
    expect(db.inTransaction).toBe(true)
    expect(line.cancel(1)).toBe(true)
    await expect(answer).rejects.toThrow(LONG_WRITE_CANCELLED)
    await refused
    expect(db.inTransaction).toBe(false)
    expect(textOf(db)).toBe('A row')
    expect(await behind).toBe('A row')
    expect(seen.ended).toEqual([false])
    expect(seen.progress.at(-1)).toMatchObject({ ended: true, outcome: 'cancelled' })
    // The work settles later, into nothing.
    job.settle()
    await turn()
    expect(ran.after).toBe(0)
    expect(textOf(db)).toBe('A row')
    expect(line.busy).toBe(false)
  })

  it('finish() can’t run the work to its end: the write rolls back as a cancelled one, and the calls behind it run', async () => {
    const db = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const job = work()
    const ran = { after: 0 }
    const answer = line.long(db, waiting(db, job.wait, ran), plain)
    const refused = answer.catch((err: unknown) => err)
    const behind = line.turn(() => textOf(db))
    await turn()
    line.finish()
    expect(db.inTransaction).toBe(false)
    expect(line.busy).toBe(false)
    expect(textOf(db)).toBe('A row')
    expect(seen.ended).toEqual([false])
    expect(String(await refused)).toContain(LONG_WRITE_CANCELLED)
    expect(await behind).toBe('A row')
    job.settle()
    await turn()
    expect(ran.after).toBe(0)
  })

  it('finish() before the wait is reached stops at it the same way', async () => {
    const db = index()
    const { seen, hooks } = hooked()
    // A pause between slices, so the write is still before its wait when the line is finished.
    const line = new WriteLine(hooks, { sliceMs: 0, pauseMs: 50 })
    const job = work()
    const ran = { after: 0 }
    const answer = line.long(db, waiting(db, job.wait, ran), plain).catch((err: unknown) => err)
    line.finish()
    expect(db.inTransaction).toBe(false)
    expect(textOf(db)).toBe('A row')
    expect(seen.ended).toEqual([false])
    expect(String(await answer)).toContain(LONG_WRITE_CANCELLED)
    expect(ran.after).toBe(0)
  })

  it('work that failed lets the next step run, which refuses the write: everything rolls back', async () => {
    const db = index()
    const { seen, hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const job = work()
    let failed = false
    function* steps(): Generator<number | WriteWait, void, void> {
      write(db, 'before the wait')
      yield {
        settled: job.wait.settled.catch(() => {
          failed = true
        }),
      }
      if (failed) throw new Error('The work could not be done.')
    }
    const answer = line.long(db, { kind: 'share', total: 0, steps: steps() }, plain)
    await turn()
    job.settle('failed')
    await expect(answer).rejects.toThrow('The work could not be done.')
    expect(textOf(db)).toBe('A row')
    expect(seen.ended).toEqual([false])
    expect(seen.progress.at(-1)).toMatchObject({ ended: true, outcome: 'failed' })
  })

  it('a wait whose promise rejects is over all the same: the next step runs', async () => {
    const db = index()
    const { hooks } = hooked()
    const line = new WriteLine(hooks, { sliceMs: 0 })
    const job = work()
    const ran = { after: 0 }
    const answer = line.long(db, waiting(db, job.wait, ran), plain)
    await turn()
    job.settle('failed')
    expect(await answer).toBe('landed')
    expect(textOf(db)).toBe('after the wait')
  })

  it('has no one go: runSteps refuses it', () => {
    const db = index()
    const ran = { after: 0 }
    expect(() => db.transaction(() => runSteps(waiting(db, work().wait, ran).steps))()).toThrow('runs through the write line alone')
    expect(textOf(db)).toBe('A row')
    expect(ran.after).toBe(0)
  })
})

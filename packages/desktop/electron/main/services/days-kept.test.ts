// The Calendar's days kept as the writes come (E110,
// docs/plans/calendar-days-list.md, `days-kept.ts`). Over the writer's walk,
// with steps that make days and years, trash and restore a day, write a note
// on one, rewrite a day's heading or move a day's place or a month's place the
// way a reload of a file edited outside Aleph writes them, the kept list
// equals a whole read after each write, read at once and read late as the
// search thread answers. Then what a note reads, what a day made reads, that
// a day costs the same at 2 years of days and at 40, the clears, the hold of a
// large write, and the check that runs under ALEPH_VERIFY_CHANGES.
//
// The kept list is held to `listCalendarDays`, whose rules the keeper's read
// of a year shares (the date a heading names, the sort by date), so a change
// to what the read gives, made alike on both sides, passes the walk (test
// audit MA8). calendar-order.test.ts's
// "lists every day in date order with its month and year, for the continuous
// calendar" holds what it gives with its answer written out: the days in
// date order, a row under a month that is no day left out, and a day's
// month and year.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { dayHeading, yearBlockId, type CalendarYear } from '@aleph/shared'
import { DAYS_BLOCK_ID } from '@aleph/org'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { DAY, SOURCE, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { throughLine, throughLineAt } from '../../../test-support/through-line.js'
import { counted, flatBetween } from '../../../test-support/counted.js'
import { letGo } from '../../../test-support/let-go.js'
import { ChangeSets } from '../change-sets.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { getOrCreateDate } from './calendar-dates.js'
import { createBlock, setBlockNote } from './block-edits.js'
import { calendarDays, listCalendarDays, readCalendarYears } from './calendar-blocks.js'
import { DaysKeeper } from './days-kept.js'
import type { Ctx } from './context.js'
import { restoreBlock, trashBlock } from './trash.js'
import { TrashHeldWatch } from './trash-held.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-days-kept-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/**
 * The walk's index with a keeper beside it, each change set given to it
 * (`step`), as the session drains them. With `late`, the first read is made
 * when it is asked and answered once the writes made right after have gone,
 * as the search thread answers.
 */
function session(options: { late?: boolean; verifyLog?: string | null; on?: Database } = {}) {
  const on = options.on ?? db
  const trashHeld = new TrashHeldWatch(on)
  trashHeld.install()
  const changes = new ChangeSets(on)
  changes.install()
  let reads = 0
  const read = options.late
    ? () => {
        reads++
        const years = readCalendarYears(on)
        return new Promise<CalendarYear[] | null>((resolve) =>
          setImmediate(() => {
            resolve(years)
          }),
        )
      }
    : null
  const keeper = new DaysKeeper({ read, verifyLog: options.verifyLog ?? null })
  const ctx: Ctx = {
    db: on,
    requestOrgSync: () => {
      trashHeld.settle()
    },
    days: keeper,
  }
  const step = () => {
    const body = changes.drain()
    if (body === null) return
    keeper.take(on, body, body.daysIn)
  }
  return { ctx, keeper, step, reads: () => reads }
}

/** The statements of one kind that `sources` hold: a year's days, the list of years, or the whole read. */
const yearDaysReads = (sources: string[]) => sources.filter((src) => src.includes('WHERE m.parent_id = ?'))
const yearsReads = (sources: string[]) => sources.filter((src) => src.includes('SELECT block_id AS id, position FROM placements'))
const wholeReads = (sources: string[]) => sources.filter((src) => src.includes('ORDER BY y.position, y.block_id'))

describe("the Calendar's kept days", () => {
  const STEPS = Number(process.env['ALEPH_WALK_STEPS'] ?? 300)
  for (const seed of [0x401d, 0x5eed]) {
    for (const late of [false, true]) {
      it(`equal a whole read after every write of a ${String(STEPS)}-step walk (seed ${seed.toString(16)}${late ? ', the first read answered late' : ''})`, async () => {
        const verifyLog = join(dir, 'days-verify.log')
        const { ctx, keeper, step } = session({ late, verifyLog })
        const random = seeded(seed + (late ? 1 : 0))
        const { ops, at, pick } = walkOps(ctx, random)
        const days = () => listCalendarDays(db).map((d) => d.blockId)
        const months = () =>
          db
            .prepare('SELECT m.id, m.block_id FROM placements m JOIN placements y ON m.parent_id = y.block_id WHERE y.parent_id = ? ORDER BY m.rowid')
            .raw()
            .all(DAYS_BLOCK_ID) as Array<[string, string]>
        const years = () => db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY rowid').pluck().all(DAYS_BLOCK_ID) as string[]
        const dayPlaces = () =>
          db
            .prepare(
              'SELECT d.id FROM placements d JOIN placements m ON d.parent_id = m.block_id JOIN placements y ON m.parent_id = y.block_id WHERE y.parent_id = ? ORDER BY d.rowid',
            )
            .pluck()
            .all(DAYS_BLOCK_ID) as string[]
        const date = () => [2024 + Math.floor(random() * 4), 1 + Math.floor(random() * 12), 1 + Math.floor(random() * 28)] as const
        ops.push(
          // A day made, a new year now and then.
          () => getOrCreateDate(ctx, ...date()),
          () => getOrCreateDate(ctx, ...date()),
          // A day trashed, and brought back.
          () => {
            trashBlock(ctx, pick(days()))
          },
          () => restoreBlock(ctx, pick(db.prepare('SELECT block_id FROM trash ORDER BY rowid').pluck().all() as string[])),
          // A note on a day.
          () => setBlockNote(ctx, pick(days()), random() < 0.3 ? '' : `Note ${String(at.n)}`),
          // A day's heading written into the table, as a reload writes it.
          () => db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(dayHeading(...date()), pick(days())),
          // A day's place moved to another month, and a month's to another year, straight in the table.
          () => db.prepare('UPDATE placements SET parent_id = ? WHERE id = ?').run(pick(months())[1], pick(dayPlaces())),
          () => db.prepare('UPDATE placements SET parent_id = ? WHERE id = ?').run(pick(years()), pick(months())[0]),
        )
        step()
        await keeper.list(db)
        let moved = 0
        let kept = await keeper.list(db)
        for (at.n = 0; at.n < STEPS; at.n++) {
          if (at.n % 50 === 0) await new Promise((resolve) => setImmediate(resolve))
          // Every twentieth step the keeper lets go, and the read after it is asked before the step's write and answered after it.
          if (at.n % 20 === 19) keeper.clear()
          const asking = at.n % 20 === 19 || at.n % 20 === 0 ? keeper.list(db) : null
          const write = () => {
            try {
              pick(ops)()
            } catch {
              // A refused operation changes nothing, or rolls back what it began.
            }
          }
          if (throughLineAt(at.n)) await throughLine(db, [write, write, write], step)
          else write()
          step()
          if (asking !== null) await asking
          const now = await keeper.list(db)
          const whole = listCalendarDays(db)
          expect(now, `step ${String(at.n)}`).toEqual(whole)
          if (JSON.stringify(now) !== JSON.stringify(kept)) moved++
          kept = now
          // The same answer through the service the window calls.
          expect(await calendarDays(ctx)).toEqual(whole)
          if (at.n % 10 === 9) await letGo()
        }
        expect(moved).toBeGreaterThan(20)
        expect(kept.length).toBeGreaterThan(1)
        // The check that runs under ALEPH_VERIFY_CHANGES wrote nothing.
        expect(existsSync(verifyLog) ? readFileSync(verifyLog, 'utf8') : '').toBe('')
      }, 300_000)
    }
  }
})

describe('a write reads only what it changes', () => {
  it('a note on a day or a row under it reads nothing', async () => {
    const { ctx, keeper, step } = session()
    const first = await keeper.list(db)
    for (const write of [() => setBlockNote(ctx, DAY, 'Bring the blue folder'), () => createBlock(ctx, 'under it', null, DAY, 'a0')]) {
      write()
      const { sources } = counted(db, step)
      expect([...yearDaysReads(sources), ...yearsReads(sources), ...wholeReads(sources)]).toEqual([])
      expect(await keeper.list(db)).toBe(first)
    }
  })

  it('a day made reads its year alone, and a new year reads the list of years and the new year alone', async () => {
    const { ctx, keeper, step } = session()
    await keeper.list(db)
    getOrCreateDate(ctx, 2026, 11, 3)
    const day = counted(db, step)
    expect(yearDaysReads(day.sources)).toHaveLength(1)
    expect(yearsReads(day.sources)).toHaveLength(0)
    expect(wholeReads(day.sources)).toHaveLength(0)
    expect(await keeper.list(db)).toEqual(listCalendarDays(db))
    getOrCreateDate(ctx, 2031, 1, 5)
    const year = counted(db, step)
    expect(yearDaysReads(year.sources)).toHaveLength(1)
    expect(yearsReads(year.sources)).toHaveLength(1)
    expect(wholeReads(year.sources)).toHaveLength(0)
    expect(await keeper.list(db)).toEqual(listCalendarDays(db))
  })

  it('a day made costs as much at 40 years as at 2', async () => {
    const made: Array<{ on: Database; at: string }> = []
    const ready = async (yearCount: number) => {
      const at = mkdtempSync(join(tmpdir(), 'aleph-days-kept-years-'))
      const on = openDatabase(at)
      made.push({ on, at })
      loadWorkspace(on, SOURCE)
      const { ctx, keeper } = session({ on })
      for (let y = 0; y < yearCount; y++) for (let m = 1; m <= 12; m++) getOrCreateDate(ctx, 1990 + y, m, 1 + (m % 5))
      const wanted = listCalendarDays(on)
      expect(await keeper.list(on)).toEqual(wanted)
      return () => {
        keeper.take(on, {}, { calendar: false, years: [yearBlockId(2026)] })
      }
    }
    try {
      const small = await ready(2)
      const large = await ready(40)
      const { message } = flatBetween(small, large)
      expect(message).toBe('')
    } finally {
      for (const { on, at } of made) {
        on.close()
        rmSync(at, { recursive: true, force: true })
      }
    }
  }, 120_000)
})

describe('the keeper lets go, and holds', () => {
  it('a change set naming everything clears it, and a clear drops a read that is out', async () => {
    const { keeper, reads } = session({ late: true })
    expect(await keeper.list(db)).toEqual(listCalendarDays(db))
    expect(reads()).toBe(1)
    // A change set naming everything: the next read reads again.
    keeper.take(db, { all: true }, undefined)
    expect(await keeper.list(db)).toEqual(listCalendarDays(db))
    expect(reads()).toBe(2)
    // A clear while a read is out drops it: the read starts again, and answers what the index holds now.
    keeper.clear()
    const asking = keeper.list(db)
    db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('2026-09-29 Tuesday', DAY)
    keeper.clear()
    expect(await asking).toEqual(listCalendarDays(db))
    expect(reads()).toBe(4)
  })

  it('a held keeper starts no read on the thread until it is let go', async () => {
    const { keeper, reads } = session({ late: true })
    keeper.hold()
    const asking = keeper.list(db)
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve))
    expect(reads()).toBe(0)
    keeper.unhold()
    expect(await asking).toEqual(listCalendarDays(db))
    expect(reads()).toBe(1)
  })

  it('the verify log catches a kept list made wrong', async () => {
    const verifyLog = join(dir, 'days-verify.log')
    const { keeper } = session({ verifyLog })
    await keeper.list(db)
    // A write the keeper's change set never named: the next update finds the lists apart.
    db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('2026-09-29 Tuesday', DAY)
    keeper.take(db, {}, { calendar: false, years: [] })
    expect(readFileSync(verifyLog, 'utf8')).toContain('[days] the kept days differ from a whole read')
  })
})

// The writer's fixed cases (audit W17): the keeper's list read as each case starts, the keeper taking each
// step's change set; at the end of a case the kept days equal a whole read.
describe("the Calendar's kept days, over the writer's cases", () => {
  it.each(SCENARIOS)('equal a whole read after %s', async (_name, run) => {
    const { ctx, keeper, step } = session()
    getOrCreateDate(ctx, 2026, 10, 7)
    step()
    await keeper.list(db)
    run(ctx, () => {
      step()
    })
    step()
    expect(await keeper.list(db)).toEqual(listCalendarDays(db))
    expect(await calendarDays(ctx)).toEqual(listCalendarDays(db))
  })
})

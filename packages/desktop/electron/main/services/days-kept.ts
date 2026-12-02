// The Calendar's days, kept in the main process as the change sets come
// (E110, docs/plans/calendar-days-list.md).
//
// Two hooks in every window read the list of every Calendar day through
// `list_calendar_days`. One read walks the year, month and day placements and
// reads each day's block: at a million blocks that is 27,757 days, 57 to 215 ms
// of SQL on the main process when the pages are in memory and 255 to 420 ms
// when they are not. A window reads the list again only when a change set
// names `days` (a day, month or year came, went or moved, or a day's heading
// changed its date), and this keeper answers that read from memory.
//
// It holds the years in the Calendar's order, each with its days in the order
// the whole read gives (`listCalendarDays`). The first read runs on the search
// thread (`SearchRuns.days`), as the whole read of every other kept list does.
// After it, each change set that names `days` carries `daysIn` (the drain's
// own field, `change-sets.ts`): the years whose days to read again, at most 366
// days each, or the Calendar's own list changed, so the list of years is read
// again too. A change set that arrived while the thread was reading is applied
// to the result once it lands.
//
// With `ALEPH_VERIFY_CHANGES`, each update and each first read is held to a
// whole read, and a difference goes where the e2e harness reads it.
// `days-kept.test.ts` holds the kept list to a whole read after each write of
// the writer's walk, with the first read answered at once and late.

import { appendFileSync } from 'node:fs'
import type { Database } from 'better-sqlite3'
import type { CalendarDay, CalendarYear, ChangeSet } from '@aleph/shared'
import { calendarYears, daysOfYears, listCalendarDays, readCalendarYears, yearDays } from './calendar-blocks.js'

/** The years a change set says to read again: the Calendar's own list changed, or these years' days did. */
interface DaysIn {
  calendar: boolean
  years: readonly string[]
}

interface Build {
  /** What change sets named while the thread's read was out: applied to its result. */
  since: { calendar: boolean; years: Set<string> }
  done: Promise<void>
}

export class DaysKeeper {
  private years: CalendarYear[] | null = null
  private answer: CalendarDay[] | null = null
  private build: Build | null = null
  private generation = 0
  /** Resolved once the large write that holds the thread's reads back has ended; null with none running. */
  private held: Promise<void> | null = null
  private unheld: (() => void) | null = null
  private readonly read: (() => Promise<CalendarYear[] | null>) | null
  private readonly verifyLog: string | null

  constructor({ read = null, verifyLog = null }: { read?: (() => Promise<CalendarYear[] | null>) | null; verifyLog?: string | null } = {}) {
    this.read = read
    this.verifyLog = verifyLog
  }

  /** No first read starts on the search thread until a large write of your own ends. */
  hold(): void {
    this.held ??= new Promise((resolve) => {
      this.unheld = resolve
    })
  }

  unhold(): void {
    const go = this.unheld
    this.held = this.unheld = null
    go?.()
  }

  /** Every day in date order: kept, or read first (on the thread when there is one). */
  async list(db: Database): Promise<CalendarDay[]> {
    for (let tries = 0; tries < 3 && this.years === null; tries++) {
      this.build ??= this.start(db)
      await this.build.done
    }
    this.years ??= readCalendarYears(db)
    return (this.answer ??= daysOfYears(this.years))
  }

  /** What a change set changed: the years it names read again in place. */
  take(db: Database, changes: Pick<ChangeSet, 'all'>, daysIn: DaysIn | undefined): void {
    if (changes.all === true) {
      this.clear()
      return
    }
    if (daysIn === undefined) return
    if (this.build !== null) {
      if (daysIn.calendar) this.build.since.calendar = true
      for (const id of daysIn.years) this.build.since.years.add(id)
    }
    if (this.years !== null) this.move(db, daysIn)
  }

  /** Nothing kept: the index was built again, a large write rolled back, or a take landed. */
  clear(): void {
    this.generation++
    this.years = this.answer = this.build = null
  }

  private start(db: Database): Build {
    const generation = this.generation
    const build: Build = { since: { calendar: false, years: new Set() }, done: Promise.resolve() }
    build.done = (async () => {
      // A read on the thread waits for a large write to end (`hold`).
      while (this.read !== null && this.held !== null) await this.held
      if (generation !== this.generation) return
      build.since = { calendar: false, years: new Set() }
      const read = this.read === null ? null : await this.read()
      if (generation !== this.generation) return
      this.years = read ?? readCalendarYears(db)
      this.answer = null
      const { since } = build
      if (read !== null && (since.calendar || since.years.size > 0)) this.move(db, { calendar: since.calendar, years: [...since.years] })
      else this.verify(db)
    })().finally(() => {
      if (this.build === build) this.build = null
    })
    return build
  }

  /** The named years' days read again in place; the list of years too when the Calendar's own list changed or a year is new. */
  private move(db: Database, { calendar, years }: DaysIn): void {
    const kept = this.years ?? []
    const named = new Set(years)
    const known = new Map(kept.map((y) => [y.id, y]))
    const again = (y: { id: string; position: string }): CalendarYear => {
      const was = known.get(y.id)
      return { ...y, days: was !== undefined && !named.has(y.id) ? was.days : yearDays(db, y.id) }
    }
    this.years = calendar || years.some((id) => !known.has(id)) ? calendarYears(db).map(again) : kept.map((y) => (named.has(y.id) ? again(y) : y))
    this.answer = null
    this.verify(db)
  }

  /** With ALEPH_VERIFY_CHANGES: the kept days against a whole read, a difference written where the e2e harness reads it. */
  private verify(db: Database): void {
    if (this.verifyLog === null || this.years === null) return
    const kept = JSON.stringify((this.answer ??= daysOfYears(this.years)))
    const whole = JSON.stringify(listCalendarDays(db))
    if (kept !== whole)
      appendFileSync(this.verifyLog, `[days] the kept days differ from a whole read\n  kept  ${kept.slice(0, 600)}\n  whole ${whole.slice(0, 600)}\n`)
  }
}

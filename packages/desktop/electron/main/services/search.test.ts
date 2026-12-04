// A field clause's comparison (`compareValuesSql`), run against the rows of a loaded index: which rows each
// comparison finds. Until 2026-12-03 the cases held the text of the SQL it writes, ported from the Rust, so a rewrite
// that kept the rule failed them and a change that kept the text and broke the comparison passed (MB7,
// docs/test-audit.md). "Is not", "is one of" and a checkbox's "is false" over rows are
// org-sync/search-property-values.test.ts's; a date's stamps and ranges, org-sync/datetime.test.ts's.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it, expect } from 'vitest'
import type { Database } from 'better-sqlite3'
import type { FilterNode, PropertyOp, TypedValue } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { compareValuesSql, translate } from './search.js'

const STAMP = '[2026-05-01 Fri 09:00]'
const h = (level: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `cv000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const PAGES = id(1)
const DUE = id(2)
const WITH = id(3)
const THIN = id(10)
const THICK = id(11)
const WORDY = id(12)
const EARLY = id(13)
const TIMED = id(14)
const TRIP = id(15)
const YESTERDAY = id(16)
const TODAY = id(17)
const LUNCH = id(18)
const DINNER = id(19)
const NEIGHBOUR = id(20)

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** A day as an active Org stamp, in the computer's zone, as the clause's "today" reads it. */
function stamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `<${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${WEEKDAYS[d.getDay()] ?? ''}>`
}

/**
 * A book of 9 pages, one of 30, and one whose count is a word; a row due on 6 May, one due on 7 May at 10:30, a trip
 * from 6 to 8 May; rows due yesterday and today; a lunch whose field picks the neighbour, and a dinner whose field
 * names the neighbour beside text.
 */
function source(): string {
  const now = new Date()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12)
  return (
    h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
    h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
    h(3, 'A thin book', THIN, ':pages: 9\n') +
    h(3, 'A thick book', THICK, ':pages: 30\n') +
    h(3, 'A book of many pages', WORDY, ':pages: many\n') +
    h(3, 'An early errand', EARLY, ':due: <2026-05-06 Wed>\n') +
    h(3, 'A call at half past ten', TIMED, ':due: <2026-05-07 Thu 10:30>\n') +
    h(3, 'A trip', TRIP, ':due: <2026-05-06 Wed>--<2026-05-08 Fri>\n') +
    h(3, 'Done yesterday', YESTERDAY, `:due: ${stamp(yesterday)}\n`) +
    h(3, 'Due today', TODAY, `:due: ${stamp(now)}\n`) +
    h(3, 'Lunch', LUNCH, `:with: [[id:${NEIGHBOUR}][the neighbour]]\n`) +
    h(3, 'Dinner', DINNER, `:with: Dinner with [[id:${NEIGHBOUR}][the neighbour]]\n`) +
    h(3, 'the neighbour', NEIGHBOUR) +
    h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
    h(3, 'pages', PAGES, ':TYPE: number\n:MULTI: false\n') +
    h(3, 'due', DUE, ':TYPE: date\n:MULTI: false\n') +
    h(3, 'with', WITH, ':TYPE: free\n:MULTI: false\n')
  )
}

const dirs: string[] = []
let db: Database | null = null
afterEach(() => {
  db?.close()
  db = null
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** The rows a field's comparison finds, by id, over an index loaded from `source()`. */
function finds(propertyId: string, op: PropertyOp, values: TypedValue[]): string[] {
  if (db === null) {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-compare-values-'))
    dirs.push(dir)
    db = openDatabase(dir)
    loadWorkspace(db, source())
  }
  const params: string[] = []
  const where = compareValuesSql(propertyId, op, values, params)
  return db
    .prepare(`SELECT b.id FROM blocks b WHERE ${where} ORDER BY b.id`)
    .pluck()
    .all(...params) as string[]
}

const number = (raw: string): TypedValue => ({ type: 'number', raw, refBlockId: null })
const date = (raw: string): TypedValue => ({ type: 'date', raw, refBlockId: null })

describe('compareValuesSql, over rows', () => {
  it('finds nothing with no value to compare against', () => {
    expect(finds(PAGES, 'lt', [])).toEqual([])
  })

  it('compares a number as a number, and leaves out a value that reads as none', () => {
    // As text, "9" sorts after "10".
    expect(finds(PAGES, 'gte', [number('10')])).toEqual([THICK])
    expect(finds(PAGES, 'lt', [number('10')])).toEqual([THIN])
  })

  it('compares a date by its first day, a time or a range after it aside', () => {
    expect(finds(DUE, 'lt', [date('2026-05-07')])).toEqual([EARLY, TRIP])
    expect(finds(DUE, 'gte', [date('2026-05-07')]).filter((r) => r === TIMED || r === EARLY)).toEqual([TIMED])
  })

  it('reads today as the day the values hold it', () => {
    const today: TypedValue = { type: 'date', raw: '', refBlockId: null, dateConstant: 'today' }
    const near = (rows: string[]) => rows.filter((r) => r === YESTERDAY || r === TODAY)
    expect(near(finds(DUE, 'lt', [today]))).toEqual([YESTERDAY])
    expect(near(finds(DUE, 'gte', [today]))).toEqual([TODAY])
  })

  it('finds a node picked as the value, and named beside text in it', () => {
    expect(finds(WITH, 'eq', [{ type: 'free', raw: 'the neighbour', refBlockId: NEIGHBOUR }])).toEqual([LUNCH, DINNER])
  })

  it('finds a row any of the values holds', () => {
    expect(finds(PAGES, 'eq', [number('9'), number('30')])).toEqual([THIN, THICK])
  })
})

// A search node's query is read from its file's `:QUERY:` line with no check on its shape, so a clause can carry an
// op this version doesn't know: one written by a later version, or by hand. It matches nothing, as a clause whose
// field is gone does, and the rest of the query still runs.
describe('a clause with an op this version does not know', () => {
  // An op a later version could write, which this version's types don't name.
  const op = 'is-like' as string

  it('matches nothing on a tag', () => {
    const params: string[] = []
    expect(translate({ kind: 'tag', op, tags: ['travel'] } as FilterNode, params, { lineage: new Map() })).toBe('1=0')
    expect(params).toEqual([])
  })

  it('matches nothing on a field', () => {
    const params: string[] = []
    expect(translate({ kind: 'property', propertyId: 'p1', op, values: [] } as FilterNode, params, { lineage: new Map() })).toBe('1=0')
    expect(params).toEqual([])
  })
})

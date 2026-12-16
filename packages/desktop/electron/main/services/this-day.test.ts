// "This day" in a clause (#1587, docs/plans/day-search-clause.md): a date
// compared with the date of the Calendar day a search node sits on, the
// nearest day above it. A tag's Template search lists nothing on the tag's
// page, and each copy on a day lists that day's own; a search a day draws
// reads the day that draws it. Fixed answers, written out.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAYS_BLOCK_ID, THIS_DAY, dayBlockId, monthBlockId, yearBlockId, type FilterNode, type SearchQuery } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { partialIndexes, planOf, wholeScans } from '../db/whole-scans.js'
import { loadWorkspace } from '../org-sync/load.js'
import { addPropertyValue } from './block-properties.js'
import { createBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { DATE_HOLDERS_ON_DAY_SQL } from './date-values.js'
import { drawnSearchResults } from './drawn-template.js'
import { positionAfterLast } from './positions.js'
import { executeSearchQuery, setBlockKind } from './search.js'
import { searchDayOf } from './search-here.js'
import { setSearchQuery } from './search-queries.js'
import { fieldRowId } from './tag-fields.js'
import { addTag } from './tag-edits.js'

const h = (lvl: number, title: string, id: string, made = '[2026-03-01 Sun 09:00]', extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${made}\n${extra}:END:\n`
/** A year, a month or a day of the Calendar: Aleph writes it no times. */
const dated = (lvl: number, title: string, id: string) => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:END:\n`
const id = (n: number) => `td000000-0000-4000-a000-${String(n).padStart(12, '0')}`

const HOME = '00000000-0000-0000-0000-000000000008'
const THE_DAY = dayBlockId(2026, 3, 4)
const NEXT_DAY = dayBlockId(2026, 3, 5)
const ON_DAY = id(1)
const AT_NINE = id(2)
const ACROSS = id(3)
const ENDS_ON = id(4)
const STARTS_ON = id(5)
const DAY_BEFORE = id(6)
const DAY_AFTER = id(7)
const MADE_ON = id(8)
const MADE_LATER = id(9)
const DAY_SEARCH = id(10)
const IN_DAY = id(11)
const NESTED_SEARCH = id(12)
const HOME_SEARCH = id(13)
const TEMPLATE_SEARCH = id(14)
const NEXT_SEARCH = id(15)
const DUE = id(20)

const dueIs = (op: 'eq' | 'lt' | 'gt' = 'eq'): FilterNode => ({
  kind: 'property',
  key: 'due',
  op,
  values: [{ type: 'date', raw: '', dateConstant: THIS_DAY }],
})
const query = (filter: FilterNode) => `:KIND: search\n:QUERY: ${JSON.stringify({ filter })}\n`

/** Each row's Due: on the day, at a moment on it, across it, ending on it, starting on it, the day before, the day after. */
const DUES: Array<[string, string]> = [
  [ON_DAY, '2026-03-04'],
  [AT_NINE, '2026-03-04T09:00'],
  [ACROSS, '2026-03-03/2026-03-05'],
  [ENDS_ON, '2026-03-02/2026-03-04'],
  [STARTS_ON, '2026-03-04/2026-03-06'],
  [DAY_BEFORE, '2026-03-03'],
  [DAY_AFTER, '2026-03-05'],
]

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', HOME) +
  h(3, 'Renew the library card', ON_DAY) +
  h(3, 'Call the dentist', AT_NINE) +
  h(3, 'Paint the fence', ACROSS) +
  h(3, 'Return the drill', ENDS_ON) +
  h(3, 'Plan the trip', STARTS_ON) +
  h(3, 'Post the parcel', DAY_BEFORE) +
  h(3, 'Water the ferns', DAY_AFTER) +
  h(3, 'Made that morning', MADE_ON, '[2026-03-04 Wed 10:00]') +
  h(3, 'Made two days on', MADE_LATER, '[2026-03-06 Fri 10:00]') +
  h(3, 'Due today', HOME_SEARCH, undefined, query(dueIs())) +
  h(2, 'Calendar', DAYS_BLOCK_ID) +
  dated(3, '2026', yearBlockId(2026)) +
  dated(4, '2026-03 March', monthBlockId(2026, 3)) +
  dated(5, '2026-03-04 Wednesday', THE_DAY) +
  h(6, 'Due today', DAY_SEARCH, undefined, query(dueIs())) +
  h(6, 'Errands', IN_DAY) +
  h(7, 'Due today', NESTED_SEARCH, undefined, query(dueIs())) +
  dated(5, '2026-03-05 Thursday', NEXT_DAY) +
  h(6, 'Due today', NEXT_SEARCH, undefined, query(dueIs())) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'daily', id(30)) +
  h(4, 'Template', id(31), undefined, ':KIND: template\n') +
  h(5, 'Due today', TEMPLATE_SEARCH, undefined, query(dueIs())) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'due', DUE, undefined, ':TYPE: date\n:MULTI: false\n')

async function withWorkspace(fn: (ctx: Ctx) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-this-day-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    for (const [holder, value] of DUES) addPropertyValue(ctx, { id: fieldRowId(holder, DUE), blockId: holder, propertyId: DUE }, value, null)
    await fn(ctx)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const sorted = (ids: string[]) => [...ids].sort()
const ids = async (ctx: Ctx, searchId: string, filter: FilterNode = dueIs()) =>
  sorted((await executeSearchQuery(ctx, searchId, { filter })).map((r) => r.block.id))
const searchUnder = (ctx: Ctx, parent: string, filter: FilterNode): string => {
  const node = createBlock(ctx, 'A search', null, parent, positionAfterLast(ctx.db, parent)).block.id
  setBlockKind(ctx, node, 'search')
  setSearchQuery(ctx, node, { filter })
  return node
}

const ON_THE_DAY = sorted([ON_DAY, AT_NINE, ACROSS, ENDS_ON, STARTS_ON])

describe('"this day" in a clause', () => {
  it("lists, on a day's page, the rows whose Due holds that day", () =>
    withWorkspace(async (ctx) => {
      expect(await ids(ctx, DAY_SEARCH)).toEqual(ON_THE_DAY)
      expect(await ids(ctx, NEXT_SEARCH)).toEqual(sorted([ACROSS, STARTS_ON, DAY_AFTER]))
    }))

  it('reads the day above a row the search sits under', () =>
    withWorkspace(async (ctx) => {
      expect(await ids(ctx, NESTED_SEARCH)).toEqual(ON_THE_DAY)
    }))

  it('compares before and after the day', () =>
    withWorkspace(async (ctx) => {
      expect(await ids(ctx, DAY_SEARCH, dueIs('lt'))).toEqual(sorted([ACROSS, ENDS_ON, DAY_BEFORE]))
      expect(await ids(ctx, DAY_SEARCH, dueIs('gt'))).toEqual(sorted([ACROSS, STARTS_ON, DAY_AFTER]))
      // Not this day: every row with no Due on it, and the rows with none.
      const not = await ids(ctx, DAY_SEARCH, {
        kind: 'all',
        children: [
          { kind: 'relation', relation: 'child-of', target: HOME },
          { kind: 'not', child: dueIs() },
        ],
      })
      expect(not).toEqual(sorted([DAY_BEFORE, DAY_AFTER, MADE_ON, MADE_LATER, HOME_SEARCH]))
    }))

  it("lists nothing on no day: on Home, and in the tag's Template on its page; the Template's copy on a day reads that day", () =>
    withWorkspace(async (ctx) => {
      expect(await ids(ctx, HOME_SEARCH)).toEqual([])
      expect(await ids(ctx, TEMPLATE_SEARCH)).toEqual([])
      // Under a Not, a clause with no day matches every row, as a missing "this node" does.
      expect(
        await ids(ctx, HOME_SEARCH, {
          kind: 'all',
          children: [
            { kind: 'relation', relation: 'child-of', target: HOME },
            { kind: 'not', child: dueIs() },
          ],
        }),
      ).toHaveLength(9)
      const tagged = createBlock(ctx, 'Wednesday’s list', null, THE_DAY, positionAfterLast(ctx.db, THE_DAY)).block.id
      addTag(ctx, tagged, 'daily')
      const copy = ctx.db.prepare("SELECT id FROM blocks WHERE template_source_id = ? AND kind = 'search'").pluck().get(TEMPLATE_SEARCH) as string
      expect(copy).toBeDefined()
      expect(await ids(ctx, copy)).toEqual(ON_THE_DAY)
    }))

  it('reads, for a search a day draws, the day that draws it, though the row it stands under has no block', () =>
    withWorkspace(async (ctx) => {
      const results = await drawnSearchResults(ctx, TEMPLATE_SEARCH, 'td000000-0000-4000-a000-0000000000ff', THE_DAY, { filter: dueIs() })
      expect(sorted(results.map((r) => r.block.id))).toEqual(ON_THE_DAY)
      const next = await drawnSearchResults(ctx, TEMPLATE_SEARCH, NEXT_DAY, NEXT_DAY, { filter: dueIs() })
      expect(sorted(next.map((r) => r.block.id))).toEqual(sorted([ACROSS, STARTS_ON, DAY_AFTER]))
    }))

  it('takes the Date clause, Created on, before and after this day', () =>
    withWorkspace(async (ctx) => {
      const made = (op: 'on' | 'before' | 'after'): FilterNode => ({
        kind: 'all',
        children: [
          { kind: 'relation', relation: 'child-of', target: HOME },
          { kind: 'time', field: 'created', op, date: THIS_DAY },
        ],
      })
      expect(await ids(ctx, DAY_SEARCH, made('on'))).toEqual([MADE_ON])
      expect(await ids(ctx, DAY_SEARCH, made('after'))).toEqual([MADE_LATER])
      expect(await ids(ctx, DAY_SEARCH, made('before'))).toEqual(sorted([ON_DAY, AT_NINE, ACROSS, ENDS_ON, STARTS_ON, DAY_BEFORE, DAY_AFTER, HOME_SEARCH]))
      expect(await ids(ctx, HOME_SEARCH, made('on'))).toEqual([])
    }))

  it('gives the date of the day a search sits on, nested or not, and none on Home', () =>
    withWorkspace(async (ctx) => {
      expect(searchDayOf(ctx, NESTED_SEARCH)).toBe('2026-03-04')
      expect(searchDayOf(ctx, DAY_SEARCH)).toBe('2026-03-04')
      expect(searchDayOf(ctx, NEXT_SEARCH)).toBe('2026-03-05')
      expect(searchDayOf(ctx, HOME_SEARCH)).toBeNull()
      expect(searchDayOf(ctx, TEMPLATE_SEARCH)).toBeNull()
      await Promise.resolve()
    }))
})

describe('"is" on a Date field, looked up from the values on its day (D15)', () => {
  /** The clause alone, and in a one-arm Any, which takes no candidate and so tests every row: the oracle. */
  const both = async (ctx: Ctx, node: string, value: string) => {
    const clause: FilterNode = { kind: 'property', key: 'due', op: 'eq', values: [{ type: 'date', raw: value }] }
    const alone: SearchQuery = { filter: clause }
    const walked: SearchQuery = { filter: { kind: 'any', children: [clause] } }
    const run = async (q: SearchQuery) => sorted((await executeSearchQuery(ctx, node, q)).map((r) => r.block.id))
    return [await run(alone), await run(walked)]
  }

  it('lists what the clause tested on every row lists, for every form a value takes', () =>
    withWorkspace(async (ctx) => {
      const odd = createBlock(ctx, 'A half-written range', null, HOME, positionAfterLast(ctx.db, HOME)).block.id
      addPropertyValue(ctx, { id: fieldRowId(odd, DUE), blockId: odd, propertyId: DUE }, '2026-12-01/garbage', null)
      const node = searchUnder(ctx, HOME, dueIs())
      const days = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-12-01', '2026-12-09']
      const moments = ['2026-03-04T09:00', '2026-03-04T08:59', '2026-03-03T23:00', '2026-03-06T00:00']
      for (const value of [...days, ...moments]) {
        const [alone, walked] = await both(ctx, node, value)
        expect(alone, value).toEqual(walked)
      }
      // The forms the rows hold were all met.
      expect((await both(ctx, node, '2026-03-04'))[0]).toEqual(ON_THE_DAY)
      expect((await both(ctx, node, '2026-12-09'))[0]).toEqual([odd])
    }))

  it('reads the two date indexes, never a field’s every value', () =>
    withWorkspace(async (ctx) => {
      const plan = planOf(ctx.db, DATE_HOLDERS_ON_DAY_SQL, ['2026-03-04', '2026-03-04', '2026-03-04', DUE])
      expect(plan.join('\n')).toContain('idx_bpv_date_day')
      expect(plan.join('\n')).toContain('idx_bpv_date_range')
      expect(wholeScans(DATE_HOLDERS_ON_DAY_SQL, plan, partialIndexes(ctx.db))).toEqual([])
      expect(plan.some((line) => /^SCAN (block_property_values|block_properties|dv|hp)\b/.test(line))).toBe(false)
    }))
})

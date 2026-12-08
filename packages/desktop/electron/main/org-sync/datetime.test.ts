// DT1 (docs/plans/datetime.md): every Date value is an active Org timestamp
// in the file. A link to a day, how builds before DT1 wrote a date, becomes
// the day's stamp at load and is written so; a stamp, a time, a range and a
// repeater round-trip; a day lists the values it falls in; the Date criterion
// compares days; a pick is one save equal to a full render.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type FilterNode, type PropertyOp, type TypedValue } from '@aleph/shared'
import { DAYS_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { getBlockProperties } from '../services/block-properties.js'
import type { Ctx } from '../services/context.js'
import { setDatePropertyValue } from '../services/date-values.js'
import { canTick } from '../services/tag-tasks.js'
import { getBlockReferences } from '../services/references.js'
import { executeSearchQuery } from '../services/search.js'
import { loadWorkspace } from './load.js'
import { OrgWriter } from './org-writer.js'
import { renderFolder, serializeWorkspace } from './sync.js'
import { writtenLabel } from '../services/labels.js'
import { writtenTitles, writtenValues } from '../../../test-support/org-text.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROPS = '00000000-0000-0000-0000-000000000005'
const HORA = 'fb000000-0000-4000-a000-000000000001'
const NOTE = 'fb000000-0000-4000-a000-000000000002'
const MEETING = 'fd000000-0000-4000-a000-000000000001'
const TRIP = 'fd000000-0000-4000-a000-000000000002'
const CALL = 'fd000000-0000-4000-a000-000000000003'
const LATER = 'fd000000-0000-4000-a000-000000000004'
const SEARCH = 'fd000000-0000-4000-a000-000000000099'
const YEAR = 'fe100000-0000-4000-a000-000000000001'
const MONTH = 'fe100000-0000-4000-a000-000000000002'
const DAY_30 = 'fe100000-0000-4000-a000-000000000003'
const OCTOBER = 'fe100000-0000-4000-a000-000000000004'
const DAY_2 = 'fe100000-0000-4000-a000-000000000005'
const EMPTY = 'fe200000-0000-4000-a000-000000000001'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// A meeting dated by a link to 30 September (the form before DT1), a trip
// over three days, a call with a span of times and a note holding a stamp
// as text, a row still waiting for its date; 30 September empty but for the
// link, 2 October with a row in it.
const SOURCE =
  h(1, 'Root', ROOT) +
  h(2, 'Home', HOME) +
  h(3, 'Meeting', MEETING, ':hora: <2026-09-30 Wed>\n') +
  h(3, 'Trip', TRIP, ':hora: <2026-10-01 Thu>--<2026-10-03 Sat>\n') +
  h(3, 'Call', CALL, ':hora: <2026-10-02 Fri 14:00-15:30 +1w>\n:note: <2026-10-02 Fri>\n') +
  h(3, 'Later', LATER, `:hora: [[id:${EMPTY}][]]\n`) +
  h(2, 'Calendar', DAYS_BLOCK_ID) +
  h(3, '2026', YEAR) +
  h(4, '2026-09 September', MONTH) +
  h(5, '2026-09-30 Wednesday', DAY_30) +
  h(4, '2026-10 October', OCTOBER) +
  h(5, '2026-10-02 Friday', DAY_2) +
  '****** Something on the second\n' +
  h(2, 'Properties', PROPS) +
  h(3, 'hora', HORA, ':TYPE: date\n:MULTI: false\n') +
  h(3, 'note', NOTE, ':TYPE: free\n:MULTI: false\n')

function withDb<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-datetime-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    return fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

async function withDbAsync<T>(source: string, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-datetime-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, source)
    return await fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Every value of `key` in the text, as its holder's Properties outline titles it (docs/plans/fields-as-rows.md). */
const titlesOf = writtenTitles

/** The holder's first value of a field, its label as shown: a stamp in a text field follows its node (EA15b part 2). */
const valueOf = (ctx: Ctx, holder: string, propertyId = HORA) => {
  const v = present(present(getBlockProperties(ctx, holder).find(p => p.propertyId === propertyId)).values[0])
  return { ...v, value: writtenLabel(ctx.db, v.id) ?? v.value }
}

describe('a Date value in the file', () => {
  it('is an Org timestamp, written back as read', () => {
    const once = withDb(SOURCE, ctx => {
      expect(valueOf(ctx, MEETING).value).toBe('2026-09-30')
      return serializeWorkspace(ctx.db)
    })
    // Each its node's heading, the stamp its title: an empty value, empty.
    expect(titlesOf(once, 'hora')).toEqual(['<2026-09-30 Wed>', '<2026-10-01 Thu>--<2026-10-03 Sat>', '<2026-10-02 Fri 14:00-15:30 +1w>', ''])
    expect(writtenValues(once, LATER)).toEqual([{ property: 'hora', definition: HORA, title: '', id: EMPTY }])
    // A second load writes the same text.
    expect(withDb(once, ctx => serializeWorkspace(ctx.db))).toBe(once)
  })

  it('keeps its value string in the index, and a stamp in a text field stays text', () => {
    withDb(SOURCE, ctx => {
      expect(valueOf(ctx, TRIP).value).toBe('2026-10-01/2026-10-03')
      expect(valueOf(ctx, CALL).value).toBe('2026-10-02T14:00/2026-10-02T15:30')
      expect(valueOf(ctx, CALL, NOTE).value).toBe('<2026-10-02 Fri>')
      expect(valueOf(ctx, LATER).value).toBe('')
      const text = serializeWorkspace(ctx.db)
      expect(titlesOf(text, 'note')).toEqual(['<2026-10-02 Fri>'])
    })
  })
})

describe('a pick', () => {
  it('writes the stamp, keeps a repeater, and each save equals a full render', () => {
    withDb(SOURCE, ctx => {
      const writer = new OrgWriter(ctx.db)
      writer.install()
      try {
        writer.render()
        // Each file the save reached, as a full render writes it (EA12b).
        const check = (label: string) => {
          const full = renderFolder(ctx.db).files
          for (const [path, text] of writer.render().files) expect(text, `${label}: ${path}`).toBe(full.get(path) ?? null)
        }
        setDatePropertyValue(ctx, valueOf(ctx, MEETING).id, '2026-10-08T22:00/2026-10-09T01:00')
        check('a range across midnight')
        setDatePropertyValue(ctx, valueOf(ctx, CALL).id, '2026-10-09T09:00')
        check('a repeating value moved')
        setDatePropertyValue(ctx, valueOf(ctx, LATER).id, '2026-10-02')
        check('an empty value picked')
        const text = serializeWorkspace(ctx.db)
        expect(titlesOf(text, 'hora')).toEqual([
          '<2026-10-08 Thu 22:00>--<2026-10-09 Fri 01:00>',
          '<2026-10-01 Thu>--<2026-10-03 Sat>',
          '<2026-10-09 Fri 09:00 +1w>',
          '<2026-10-02 Fri>',
        ])
        setDatePropertyValue(ctx, valueOf(ctx, LATER).id, '')
        check('cleared')
        expect(() => { setDatePropertyValue(ctx, valueOf(ctx, LATER).id, 'next friday') }).toThrow(/not a date value: next friday/)
      } finally {
        writer.uninstall()
      }
    })
  })
})

describe('a repeat set in Aleph (DT4)', () => {
  it('rewrites the stamp\'s repeater and keeps the value string; each save equals a full render', () => {
    withDb(SOURCE, ctx => {
      const writer = new OrgWriter(ctx.db)
      writer.install()
      try {
        writer.render()
        // Each file the save reached, as a full render writes it (EA12b).
        const check = (label: string) => {
          const full = renderFolder(ctx.db).files
          for (const [path, text] of writer.render().files) expect(text, `${label}: ${path}`).toBe(full.get(path) ?? null)
        }
        const meeting = valueOf(ctx, MEETING)
        expect(meeting.repeat).toBeUndefined()
        expect(valueOf(ctx, CALL).repeat).toBe('+1w')
        setDatePropertyValue(ctx, meeting.id, meeting.value, '+2w')
        check('a repeat set')
        expect(valueOf(ctx, MEETING)).toMatchObject({ value: '2026-09-30', repeat: '+2w' })
        setDatePropertyValue(ctx, valueOf(ctx, CALL).id, valueOf(ctx, CALL).value, '+1m')
        check('a repeat replaced')
        setDatePropertyValue(ctx, valueOf(ctx, CALL).id, '2026-10-09T09:00')
        check('a new pick keeps it')
        expect(titlesOf(serializeWorkspace(ctx.db), 'hora').slice(0, 3)).toEqual([
          '<2026-09-30 Wed +2w>',
          '<2026-10-01 Thu>--<2026-10-03 Sat>',
          '<2026-10-09 Fri 09:00 +1m>',
        ])
        setDatePropertyValue(ctx, valueOf(ctx, MEETING).id, '2026-09-30', '')
        check('a repeat dropped')
        expect(valueOf(ctx, MEETING).repeat).toBeUndefined()
        expect(() => { setDatePropertyValue(ctx, valueOf(ctx, MEETING).id, '2026-09-30', 'weekly') }).toThrow(/not a repeater: weekly/)
      } finally {
        writer.uninstall()
      }
    })
  })

  it('is offered where a tick can happen: a row with its checkbox', () => {
    const tasked = SOURCE.replace('*** Meeting\n', '*** TODO Meeting\n')
    withDb(tasked, ctx => {
      expect(canTick(ctx.db, MEETING)).toBe(true)
      expect(canTick(ctx.db, TRIP)).toBe(false)
      expect(canTick(ctx.db, HORA)).toBe(false)
    })
  })
})

describe('a day', () => {
  it('lists the Date values it falls in under their field', () => {
    withDb(SOURCE, ctx => {
      const refs = getBlockReferences(ctx, DAY_2, 50, 0, 50, 0, 50, 0, null)
      const hora = refs.appearsAsProperty.find(g => g.propertyName === 'hora')
      expect(hora?.entries.map(e => e.block.id).sort()).toEqual([TRIP, CALL].sort())
      // A text field's stamp is no date.
      expect(refs.appearsAsProperty.find(g => g.propertyName === 'note')).toBeUndefined()
    })
  })
})

describe('the Date criterion', () => {
  const dated = (op: PropertyOp, raw: string): Promise<string[]> => {
    const values: TypedValue[] = [{ type: 'date', raw, refBlockId: null }]
    const filter: FilterNode = { kind: 'property', key: 'hora', op, values }
    return withDbAsync(SOURCE, async ctx =>
      (await executeSearchQuery(ctx, SEARCH, { filter })).map(r => r.block.content).sort(),
    )
  }

  it('compares a value by its days', async () => {
    expect(await dated('eq', '2026-10-02')).toEqual(['Call', 'Trip'])
    expect(await dated('eq', '2026-09-30')).toEqual(['Meeting'])
    expect(await dated('lt', '2026-10-01')).toEqual(['Meeting'])
    expect(await dated('gt', '2026-10-02')).toEqual(['Trip'])
    expect(await dated('gte', '2026-10-02')).toEqual(['Call', 'Trip'])
    // Is not: none of its values on the day, a row with no value included.
    expect(await dated('neq', '2026-10-02')).toEqual(['Later', 'Meeting', 'Something on the second'])
  })

  // A moment (a time picked in the clause, 2026-10-12): a value's start and
  // end are moments too, a day with none running from its start to its end.
  it('compares a value with a moment, to the minute', async () => {
    expect(await dated('eq', '2026-10-02T15:00')).toEqual(['Call', 'Trip'])
    expect(await dated('eq', '2026-10-02T16:00')).toEqual(['Trip'])
    expect(await dated('lt', '2026-10-02T14:00')).toEqual(['Meeting', 'Trip'])
    expect(await dated('lte', '2026-10-02T14:00')).toEqual(['Call', 'Meeting', 'Trip'])
    expect(await dated('gt', '2026-10-02T15:00')).toEqual(['Call', 'Trip'])
    expect(await dated('gt', '2026-10-02T16:00')).toEqual(['Trip'])
    expect(await dated('gt', '2026-10-03T23:59')).toEqual(['Trip'])
    expect(await dated('gt', '2026-10-04T00:00')).toEqual([])
  })

  it('reads Now as this moment, Today as this day', async () => {
    const live = (op: PropertyOp, dateConstant: 'now' | 'today'): Promise<string[]> => {
      const values: TypedValue[] = [{ type: 'date', raw: '', refBlockId: null, dateConstant }]
      const filter: FilterNode = { kind: 'property', key: 'hora', op, values }
      return withDbAsync(SOURCE, async ctx =>
        (await executeSearchQuery(ctx, SEARCH, { filter })).map(r => r.block.content).sort(),
      )
    }
    // Every value here is in the past.
    expect(await live('lt', 'now')).toEqual(['Call', 'Meeting', 'Trip'])
    expect(await live('gt', 'now')).toEqual([])
    expect(await live('lt', 'today')).toEqual(['Call', 'Meeting', 'Trip'])
  })
})

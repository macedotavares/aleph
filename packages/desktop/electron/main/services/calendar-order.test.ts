// The calendar in date order (docs/plans/emacs-org-file.md, change 6). A new
// year, month or day used to go after the last one, so the calendar ran in
// the order days were first visited. A row under a month that is not a day
// keeps its own place. Its headings are Org's datetree names, read by the
// date (docs/plans/datetree-names.md).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { getOrCreateDate } from './calendar-dates.js'
import { calendarDayDates, listCalendarDays } from './calendar-blocks.js'
import type { Ctx } from './context.js'
import { withoutPropertyDrawers } from '../org-sync/test-support.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`

/** Days out of date order, as a file edited by hand holds them, each with a row. */
const VISITED = `${HEAD}*** 2026
**** 2026-09 September
***** 2026-09-22 Tuesday
****** met Ana
***** 2026-09-15 Tuesday
****** a plan
***** Week notes
****** busy
***** 2026-09-07 Monday
****** trip
**** 2026-05 May
***** 2026-05-25 Monday
****** a
***** 2026-05-24 Sunday
****** b
*** 2025
**** 2025-12 December
***** 2025-12-31 Wednesday
****** year end
`

/**
 * A calendar a Portuguese Emacs's datetree filed into: its words are its
 * locale's, and one weekday is typed wrong.
 */
const CAPTURED = `${HEAD}*** 2026
**** 2026-09 setembro
***** 2026-09-24 quinta
****** captured in Emacs
***** 2026-09-25 Monday
****** wrong weekday
`

function withCtx<T>(source: string, fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-calendar-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The calendar's headings, in file order. */
const calendarHeadings = (text: string) => {
  const lines = text.split('\n')
  const from = lines.indexOf('** Calendar') + 1
  const to = lines.findIndex((l, i) => i >= from && /^\*{1,2} /u.test(l))
  return lines.slice(from, to === -1 ? undefined : to).filter(l => /^\*{3,5} /u.test(l))
}

describe('the calendar in date order', () => {
  it('puts an older file in order on load, and a row that is not a day keeps its slot', () => {
    withCtx(VISITED, ctx => {
      const text = serializeWorkspace(ctx.db)
      expect(calendarHeadings(text)).toEqual([
        '*** 2025', '**** 2025-12 December', '***** 2025-12-31 Wednesday',
        '*** 2026', '**** 2026-05 May', '***** 2026-05-24 Sunday', '***** 2026-05-25 Monday',
        '**** 2026-09 September', '***** 2026-09-07 Monday', '***** 2026-09-15 Tuesday', '***** Week notes',
        '***** 2026-09-22 Tuesday',
      ])
      // The days take their rows with them.
      expect(withoutPropertyDrawers(text)).toContain('***** 2026-09-07 Monday\n****** trip\n')
      loadWorkspace(ctx.db, text)
      expect(serializeWorkspace(ctx.db)).toBe(text)
    })
  })

  it('files a new day, month or year where its date goes', () => {
    withCtx(VISITED, ctx => {
      getOrCreateDate(ctx, 2026, 9, 20)
      getOrCreateDate(ctx, 2026, 7, 4)
      getOrCreateDate(ctx, 2024, 1, 2)
      getOrCreateDate(ctx, 2026, 9, 30)
      const order = ctx.db
        .prepare(
          'WITH RECURSIVE cal(id, depth, path) AS ( ' +
            "SELECT p.block_id, 1, p.position FROM placements p WHERE p.parent_id = '00000000-0000-0000-0000-000000000003' " +
            'UNION ALL SELECT p.block_id, c.depth + 1, c.path || \'/\' || p.position FROM placements p JOIN cal c ON p.parent_id = c.id WHERE c.depth < 3) ' +
            'SELECT b.content FROM cal JOIN blocks b ON b.id = cal.id ORDER BY cal.path',
        )
        .pluck()
        .all()
      expect(order).toEqual([
        '2024', '2024-01 January', '2024-01-02 Tuesday',
        '2025', '2025-12 December', '2025-12-31 Wednesday',
        '2026', '2026-05 May', '2026-05-24 Sunday', '2026-05-25 Monday', '2026-07 July', '2026-07-04 Saturday',
        '2026-09 September', '2026-09-07 Monday', '2026-09-15 Tuesday', 'Week notes', '2026-09-20 Sunday',
        '2026-09-22 Tuesday', '2026-09-30 Wednesday',
      ])
    })
  })

  it('lists every day in date order with its month and year, for the continuous calendar', () => {
    withCtx(VISITED, ctx => {
      const days = listCalendarDays(ctx.db)
      // A row under a month that is no day ("Week notes") is left out.
      expect(days.map(d => d.iso)).toEqual([
        '2025-12-31', '2026-05-24', '2026-05-25', '2026-09-07', '2026-09-15', '2026-09-22',
      ])
      const path = getOrCreateDate(ctx, 2026, 9, 15)
      expect(days.find(d => d.iso === '2026-09-15')).toEqual({
        blockId: path.dayId, placementId: expect.any(String), iso: '2026-09-15', monthId: path.monthId, yearId: path.yearId,
      })
    })
  })

  it('reads a day Emacs filed by its date, whatever its words, and opens it', () => {
    withCtx(CAPTURED, ctx => {
      const dates = calendarDayDates(ctx.db)
      expect([...dates.values()].sort()).toEqual(['2026-09-24', '2026-09-25'])
      // The day is found by its date, never doubled, and keeps its words.
      const first = getOrCreateDate(ctx, 2026, 9, 24)
      const again = getOrCreateDate(ctx, 2026, 9, 25)
      expect(dates.get(first.dayId)).toBe('2026-09-24')
      expect(dates.get(again.dayId)).toBe('2026-09-25')
      expect(calendarHeadings(serializeWorkspace(ctx.db))).toEqual([
        '*** 2026', '**** 2026-09 setembro', '***** 2026-09-24 quinta', '***** 2026-09-25 Monday',
      ])
    })
  })

  it('names a date that is none as a typed error', () => {
    withCtx(HEAD, ctx => {
      expect(() => getOrCreateDate(ctx, 2026, 2, 30)).toThrow(/not a calendar date/)
      expect(() => getOrCreateDate(ctx, 2026, 13, 1)).toThrow(/not a calendar date/)
    })
  })
})

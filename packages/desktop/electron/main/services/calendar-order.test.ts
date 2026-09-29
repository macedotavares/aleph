// The calendar in date order (docs/plans/emacs-org-file.md, change 6). A new
// year, month or day used to go after the last one, so the calendar ran in
// the order days were first visited. A row under a month that is not a day
// keeps its own place.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { getOrCreateDate } from './blocks.js'
import type { Ctx } from './context.js'
import { withoutPropertyDrawers } from '../org-sync/test-support.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`

/** Days as a file written by first visit holds them, each with a row. */
const VISITED = `${HEAD}*** 2026
**** September
***** 22
****** met Ana
***** 15
****** a plan
***** Week notes
****** busy
***** 7
****** trip
**** May
***** 25
****** a
***** 24
****** b
*** 2025
**** December
***** 31
****** year end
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
        '*** 2025', '**** December', '***** 31',
        '*** 2026', '**** May', '***** 24', '***** 25',
        '**** September', '***** 7', '***** 15', '***** Week notes', '***** 22',
      ])
      // The days take their rows with them.
      expect(withoutPropertyDrawers(text)).toContain('***** 7\n****** trip\n')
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
        '2024', 'January', '2',
        '2025', 'December', '31',
        '2026', 'May', '24', '25', 'July', '4',
        'September', '7', '15', 'Week notes', '20', '22', '30',
      ])
    })
  })
})

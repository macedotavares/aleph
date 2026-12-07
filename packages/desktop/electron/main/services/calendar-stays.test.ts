// A year, a month or a day stays at its date in the Calendar (#1308). Its
// place is its date, as its heading is: a move out of the Calendar, into a
// day, onto a tag or among its siblings is refused before the move writes
// anything, so none becomes a plain row that takes a new heading and other
// names. A row inside a day, or written by hand at a calendar level, moves as
// any row does.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, TEMPLATE_KIND, dayBlockId, generateKeyBetween, monthBlockId, yearBlockId } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { addTag } from './tag-edits.js'
import { findTagBlock, getTagContainer } from './tag-blocks.js'
import { isCalendarBlock } from './calendar-blocks.js'
import type { Ctx } from './context.js'
import { mayHaveOtherNames } from './other-names.js'
import { movePlacement } from './placement-edits.js'

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-28 Mon 09:00]\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME_BLOCK_ID)}*** A row
** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-09 September
***** 2026-09-07 Monday
****** trip
***** 2026-09-15 Tuesday
****** a plan
***** Week notes
**** 2026-10 October
***** 2026-10-01 Thursday
****** a note
`

const YEAR = yearBlockId(2026)
const SEPTEMBER = monthBlockId(2026, 9)
const SEVENTH = dayBlockId(2026, 9, 7)
const FIFTEENTH = dayBlockId(2026, 9, 15)
const FIRST_OF_OCTOBER = dayBlockId(2026, 10, 1)
const STAYS = /stays at its date in the Calendar/u

function withCtx(fn: (ctx: Ctx) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-calendar-stays-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, SOURCE)
    fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The placement of `blockId` and where it stands: its parent and its key. */
function placeOf(ctx: Ctx, blockId: string): { id: string; parent: string; position: string } {
  const place = ctx.db.prepare('SELECT id, parent_id AS parent, position FROM placements WHERE block_id = ?').get(blockId) as
    | { id: string; parent: string; position: string }
    | undefined
  if (place === undefined) throw new Error(`no placement of ${blockId}`)
  return place
}

const blockNamed = (ctx: Ctx, content: string) => ctx.db.prepare('SELECT id FROM blocks WHERE content = ?').pluck().get(content) as string

describe('a year, a month or a day in the Calendar', () => {
  it('is refused a move out of the Calendar, into a day or onto a tag, before any write, and stays a date that takes no other names', () => {
    withCtx((ctx) => {
      addTag(ctx, blockNamed(ctx, 'A row'), 'trip')
      const tag = findTagBlock(ctx, 'trip') ?? ''
      expect(getTagContainer(ctx, tag, TEMPLATE_KIND)).toBeNull()
      const moves: Array<[block: string, to: string]> = [
        [SEPTEMBER, FIRST_OF_OCTOBER],
        [SEVENTH, HOME_BLOCK_ID],
        [YEAR, HOME_BLOCK_ID],
        [FIFTEENTH, blockNamed(ctx, 'A row')],
        // Onto a tag, which would take it in a Template made for it.
        [SEVENTH, tag],
      ]
      for (const [block, to] of moves) {
        const before = placeOf(ctx, block)
        expect(() => movePlacement(ctx, before.id, to, generateKeyBetween(null, null)), `${block} to ${to}`).toThrow(STAYS)
        expect(placeOf(ctx, block), block).toEqual(before)
        expect([isCalendarBlock(ctx.db, block), mayHaveOtherNames(ctx, block)], block).toEqual([true, false])
      }
      // Refused before the move writes anything.
      expect(getTagContainer(ctx, tag, TEMPLATE_KIND)).toBeNull()
    })
  })

  it('is refused a move among its siblings or into another month, as a date', () => {
    withCtx((ctx) => {
      const seventh = placeOf(ctx, SEVENTH)
      const fifteenth = placeOf(ctx, FIFTEENTH)
      expect(() => movePlacement(ctx, seventh.id, SEPTEMBER, generateKeyBetween(fifteenth.position, null))).toThrow(STAYS)
      expect(() => movePlacement(ctx, seventh.id, monthBlockId(2026, 10), generateKeyBetween(null, null))).toThrow(STAYS)
      expect(placeOf(ctx, SEVENTH)).toEqual(seventh)
    })
  })

  it('leaves a row inside a day, and a row written by hand at a day’s level, to move as any row', () => {
    withCtx((ctx) => {
      const trip = blockNamed(ctx, 'trip')
      movePlacement(ctx, placeOf(ctx, trip).id, FIFTEENTH, generateKeyBetween(placeOf(ctx, blockNamed(ctx, 'a plan')).position, null))
      expect(placeOf(ctx, trip).parent).toBe(FIFTEENTH)
      const weekNotes = blockNamed(ctx, 'Week notes')
      expect(placeOf(ctx, weekNotes).parent).toBe(SEPTEMBER)
      movePlacement(ctx, placeOf(ctx, weekNotes).id, FIRST_OF_OCTOBER, generateKeyBetween(null, null))
      expect(placeOf(ctx, weekNotes).parent).toBe(FIRST_OF_OCTOBER)
    })
  })
})

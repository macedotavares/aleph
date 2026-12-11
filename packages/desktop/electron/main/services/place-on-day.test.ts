// Bring back on… (backlog #128): the node placed last on a day, made if it
// has no page yet, the same node in both places, and its line in the day's
// file the node's own link, which Emacs reads.

import { describe, expect, it } from 'vitest'
import { LIBRARY_BLOCK_ID, present } from '@aleph/shared'
import { DAYS_BLOCK_ID } from '@aleph/org'
import { placeOnDay } from './place-on-day.js'
import { getOrCreateDate } from './calendar-dates.js'
import { setTaskState } from './block-edits.js'
import { renderFolder } from '../org-sync/sync.js'
import { withIndex } from '../../../test-support/with-index.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const TASK = 'b1280000-0000-4000-a000-000000000001'
const OTHER = 'b1280000-0000-4000-a000-000000000002'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** TODO Call the boat yard
${drawer(TASK)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-10 October
***** 2026-10-14 Wednesday
****** Paint the shed
${drawer(OTHER)}`

const placesOf = (ctx: Parameters<typeof placeOnDay>[0], blockId: string) =>
  ctx.db
    .prepare('SELECT parent_id AS parentId, is_reference AS isReference FROM placements WHERE block_id = ? ORDER BY created_at, rowid')
    .all(blockId) as Array<{
    parentId: string
    isReference: number
  }>

describe('Bring back on… (backlog #128)', () => {
  it('places the node last on a day it makes, its own placement, the same node', () => {
    withIndex(SOURCE, (ctx) => {
      const placed = present(placeOnDay(ctx, TASK, 2026, 11, 3))
      const { dayId } = getOrCreateDate(ctx, 2026, 11, 3)
      expect(placed).toMatchObject({ blockId: TASK, parentId: dayId, isReference: false })
      // Two places, so the Library files it too (spec §7.2), as any clone.
      expect(placesOf(ctx, TASK).map((p) => p.parentId)).toEqual(['00000000-0000-0000-0000-000000000008', dayId, LIBRARY_BLOCK_ID])
      // One node: ticked on the day, it is ticked at home.
      setTaskState(ctx, TASK, 'done')
      const state = ctx.db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(TASK)
      expect(state).toBe('done')
      // The day's file holds the node's own link, which plain Emacs follows.
      const month = present(renderFolder(ctx.db).files.get('calendar/2026-11.org'))
      expect(month).toContain(`[[id:${TASK}]`)
      expect(month).not.toContain(`[[ref:${TASK}]`)
    })
  })

  it('goes after the rows the day holds', () => {
    withIndex(SOURCE, (ctx) => {
      const { dayId } = getOrCreateDate(ctx, 2026, 10, 14)
      const placed = present(placeOnDay(ctx, TASK, 2026, 10, 14))
      const order = ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(dayId)
      expect(order).toEqual([OTHER, TASK])
      expect(placed.parentId).toBe(dayId)
    })
  })

  it('does nothing where the node is on that day already', () => {
    withIndex(SOURCE, (ctx) => {
      expect(placeOnDay(ctx, OTHER, 2026, 10, 14)).toBeNull()
      present(placeOnDay(ctx, TASK, 2026, 11, 3))
      expect(placeOnDay(ctx, TASK, 2026, 11, 3)).toBeNull()
      expect(placesOf(ctx, TASK).filter((p) => p.parentId !== LIBRARY_BLOCK_ID)).toHaveLength(2)
    })
  })

  it('refuses an anchor and a calendar block', () => {
    withIndex(SOURCE, (ctx) => {
      expect(() => placeOnDay(ctx, DAYS_BLOCK_ID, 2026, 11, 3)).toThrow(/not placed on a day/)
      const { dayId } = getOrCreateDate(ctx, 2026, 10, 14)
      expect(() => placeOnDay(ctx, dayId, 2026, 11, 3)).toThrow(/not placed on a day/)
      expect(() => placeOnDay(ctx, 'b1280000-0000-4000-a000-00000000ffff', 2026, 11, 3)).toThrow(/ffff/)
    })
  })
})

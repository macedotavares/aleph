// A year's months across two devices once a month's heading is retitled
// outside Aleph into a title that names no date (backlog #1512). A load puts
// such a row after the year's dated months (`sortCalendar`), and so does the
// reload of the computer that reads the edit. The other computer takes the
// retitle as the month's record. Where the year's list reads alike in the
// document before and after, the record comes with no list, and the take
// sorts the year's list all the same: an empty month this computer made,
// which the files and the document leave out, stood after the retitled one.

import { describe, expect, it } from 'vitest'
import { yearBlockId } from '@aleph/shared'
import { createBlock } from '../services/block-edits.js'
import { getOrCreateDate } from '../services/calendar-dates.js'
import { positionAfterLast } from '../services/positions.js'
import { loadBroadcast } from '../org-sync/load-files.js'
import { reloadByHeading } from '../org-sync/reload-plan.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { exchange, loadsAsSaved, same, settled, withDevices, type Device } from '../../../test-support/devices.js'

/** The headings a year holds on `d`, in order, the months the files leave out among them. */
const monthsOf = (d: Device): string[] =>
  d.ctx.db
    .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position, p.rowid')
    .pluck()
    .all(yearBlockId(2026)) as string[]

/** A day of 2026 on `d`, with a row in it or none, a minute after its last write. */
function dated(d: Device, month: number, day: number, row: boolean): void {
  d.clock.now += 60_000
  const { dayId } = getOrCreateDate(d.ctx, 2026, month, day)
  if (row) createBlock(d.ctx, `A row on ${month}/${day}`, null, dayId, positionAfterLast(d.ctx.db, dayId))
  settled(d)
}

/** A month's heading on `d` given a title that names no date, in its files outside Aleph, and the reload that reads it. */
function retitledOutside(d: Device, heading: string): void {
  d.clock.now += 60_000
  const saved = renderWorkspace(d.ctx.db)
  const before = { text: saved.text, trash: renderTrash(d.ctx.db, saved.written).text }
  const after = { text: before.text.replace(`* ${heading}\n`, `* ${heading}, retitled\n`), trash: before.trash }
  expect(after.text).not.toBe(before.text)
  expect(reloadByHeading(d.ctx.db, before, after, { syncTagTemplate: loadBroadcast, now: d.clock.now }).ok).toBe(true)
  settled(d)
}

describe('a month retitled outside Aleph into no date, across two devices (#1512)', () => {
  it('goes after the dated months on the device that takes its record, the year’s list carried with it', async () => {
    await withDevices((a, b) => {
      dated(a, 10, 1, true)
      exchange([a, b])
      // September stood first: the reload moves it, and the year's list goes with the record.
      retitledOutside(a, '2026-09 September')
      expect(monthsOf(a)).toEqual(['2026-10 October', '2026-09 September, retitled'])
      exchange([a, b])
      expect(monthsOf(b)).toEqual(monthsOf(a))
      same(a, b, 'after the retitle')
      for (const d of [a, b]) expect(loadsAsSaved(d.ctx.db)).toEqual([])
    })
  })

  it('goes after an empty month the taking device holds, the record come with no list', async () => {
    await withDevices((a, b) => {
      dated(a, 10, 1, true)
      exchange([a, b])
      // An empty month on b alone: the files and the document leave it out.
      dated(b, 11, 3, false)
      exchange([a, b])
      expect(monthsOf(b)).toEqual(['2026-09 September', '2026-10 October', '2026-11 November'])
      // October stood last on a: its year's list reads as before, and the record goes alone.
      retitledOutside(a, '2026-10 October')
      expect(monthsOf(a)).toEqual(['2026-09 September', '2026-10 October, retitled'])
      exchange([a, b])
      expect(monthsOf(b)).toEqual(['2026-09 September', '2026-11 November', '2026-10 October, retitled'])
      same(a, b, 'after the retitle')
      // November given a row: the files b saves hold its month, and load as its index.
      dated(b, 11, 3, true)
      expect(loadsAsSaved(b.ctx.db)).toEqual([])
      exchange([a, b])
      expect(monthsOf(a)).toEqual(monthsOf(b))
      same(a, b, 'after the empty month takes a row')
      for (const d of [a, b]) expect(loadsAsSaved(d.ctx.db)).toEqual([])
    })
  })
})

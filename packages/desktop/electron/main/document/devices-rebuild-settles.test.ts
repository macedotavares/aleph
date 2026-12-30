// Both computers rest after a rebuild, across two computers (backlog #2126).
// A rebuild builds a fresh index, which no trigger watched, and the document
// reads it again by what it holds: the lists it holds rows in and the trash
// rows it holds. What the rebuild took away and left no trace of was never
// read again, so the record kept it, and the two computers wrote to each
// other without end:
//
// - a list the rebuild emptied kept its row in the record: the row was moved
//   back outside Aleph, or moved there in the second before a crash, and the
//   other computer showed it in both places (`droppedBy`'s `emptied`);
// - a row the rebuild holds out of the Trash kept its trash row: a delete
//   made in the second before a crash, or undone outside Aleph, and the other
//   computer left its day out of the record (`droppedBy`'s `untrashed`);
// - a day trashed whole that the bring-back made again from its date came
//   back out of the Trash, since the record keeps no record of a day the
//   files leave out (`madeDays` in `missed-rows.ts`).
//
// In each case `a` writes the files and `b` doesn't.

import { describe, expect, it } from 'vitest'
import { createBlock } from '../services/block-edits.js'
import { getOrCreateDate } from '../services/calendar-dates.js'
import { movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { trashBlock } from '../services/trash.js'
import { idsIn } from '../local-state.js'
import { documentState } from './test-support.js'
import { exchange, rebuiltFrom, recordsOnly, roundsToRest, same, savedTexts, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { DAY, DAY_ROW, HOME } from '../../../test-support/writer-workspace.js'

/** The blocks `d`'s index places under `parent`, in order. */
const childrenIn = (d: Device, parent: string): string[] =>
  d.ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid').pluck().all(parent) as string[]
/** The blocks `d`'s record lists under `parent`, in order. */
const listedIn = (d: Device, parent: string): string[] => (documentState(d.doc.store).lists[parent] ?? []).map((e) => e.b)
/** The id of `d`'s placement of `id` under `parent`. */
const placementIn = (d: Device, id: string, parent: string): string =>
  d.ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, parent) as string
/** Whether `d`'s index holds `id` in the Trash. */
const inTrash = (d: Device, id: string): boolean => d.ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
/** Whether `d`'s record keeps a trash row of `id`. */
const recordTrashes = (d: Device, id: string): boolean => documentState(d.doc.store).settings['trash']?.[id] !== undefined

/** "This week" and "Call the plumber" under Home on both computers, with "Water the ferns" under "This week" when `another`. */
function twoRows(a: Device, b: Device, another: boolean): { week: string; plumber: string; ferns: string | null } {
  const week = createBlock(a.ctx, 'This week', null, HOME, positionAfterLast(a.ctx.db, HOME)).block.id
  const plumber = createBlock(a.ctx, 'Call the plumber', null, HOME, positionAfterLast(a.ctx.db, HOME)).block.id
  const ferns = another ? createBlock(a.ctx, 'Water the ferns', null, week, positionAfterLast(a.ctx.db, week)).block.id : null
  settled(a)
  exchange([a, b])
  return { week, plumber, ferns }
}

/** `id` moved on `d` from under Home to the end of `to`. */
function movedUnder(d: Device, id: string, to: string): void {
  movePlacement(d.ctx, placementIn(d, id, HOME), to, positionAfterLast(d.ctx.db, to))
  settled(d)
}

/** What `b` wrote taken by `a`, then `a` built again from `lastWrite` as a crash's rebuild builds it, kept to its ids. */
function takenThenCrashed(a: Device, b: Device, lastWrite: ReturnType<typeof savedTexts>): void {
  settled(b)
  a.doc.take()
  settled(a)
  rebuiltFrom(a, lastWrite, { written: idsIn(lastWrite.text) })
}

describe('a list a rebuild empties reaches the record, across two computers (#2126)', () => {
  it('a row moved back to Home outside Aleph, the only one under its list, rests under Home on both computers', async () => {
    await withDevices(
      (a, b) => {
        const { week, plumber } = twoRows(a, b, false)
        const underHome = savedTexts(a)
        movedUnder(a, plumber, week)
        exchange([a, b])
        // The files as they were before the move: another editor moved it back.
        rebuiltFrom(a, underHome)
        expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(childrenIn(d, HOME), `${label}: under Home`).toContain(plumber)
          expect(childrenIn(d, week), `${label}: under This week`).toEqual([])
          expect(listedIn(d, week), `${label}: the record's This week`).toEqual([])
          expect(recordsOnly(d), label).toEqual([])
        }
        same(a, b, 'after the rebuild')
      },
      [true, false],
    )
  }, 120_000)

  it('a row moved on the other computer in the second before a crash, the only one under its list, rests where the files place it', async () => {
    await withDevices(
      (a, b) => {
        const { week, plumber } = twoRows(a, b, false)
        const lastWrite = savedTexts(a)
        movedUnder(b, plumber, week)
        takenThenCrashed(a, b, lastWrite)
        expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(childrenIn(d, HOME), `${label}: under Home`).toContain(plumber)
          expect(childrenIn(d, week), `${label}: under This week`).toEqual([])
          expect(listedIn(d, week), `${label}: the record's This week`).toEqual([])
          expect(recordsOnly(d), label).toEqual([])
        }
        same(a, b, 'after the rebuild')
      },
      [true, false],
    )
  }, 120_000)

  it('with another row left in the list, the row rests under Home and the other stays (the control)', async () => {
    await withDevices(
      (a, b) => {
        const { week, plumber, ferns } = twoRows(a, b, true)
        const underHome = savedTexts(a)
        movedUnder(a, plumber, week)
        exchange([a, b])
        rebuiltFrom(a, underHome)
        expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(childrenIn(d, HOME), `${label}: under Home`).toContain(plumber)
          expect(childrenIn(d, week), `${label}: under This week`).toEqual([ferns])
          expect(listedIn(d, week), `${label}: the record's This week`).toEqual([ferns])
        }
        same(a, b, 'after the rebuild')
      },
      [true, false],
    )
  }, 120_000)

  it('a row the files hold, moved under a row that comes back as its only row, stays where the files place it on both computers (#2050)', async () => {
    await withDevices(
      (a, b) => {
        const { plumber } = twoRows(a, b, false)
        const lastWrite = savedTexts(a)
        const week = createBlock(b.ctx, 'Next week', null, HOME, positionAfterLast(b.ctx.db, HOME)).block.id
        movedUnder(b, plumber, week)
        takenThenCrashed(a, b, lastWrite)
        expect(childrenIn(a, week), 'a: the row comes back with no rows').toEqual([])
        expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(childrenIn(d, HOME), `${label}: under Home`).toEqual(expect.arrayContaining([plumber, week]))
          expect(childrenIn(d, week), `${label}: under Next week`).toEqual([])
          expect(listedIn(d, week), `${label}: the record's Next week`).toEqual([])
          expect(recordsOnly(d), label).toEqual([])
        }
        same(a, b, 'after the rebuild')
      },
      [true, false],
    )
  }, 120_000)
})

describe('a day a rebuild changes reaches the record, across two computers (#2126)', () => {
  it("a day's one row, trashed on the other computer in the second before a crash, comes out of the Trash on both, with its day", async () => {
    await withDevices(
      (a, b) => {
        const lastWrite = savedTexts(a)
        trashBlock(b.ctx, DAY_ROW)
        takenThenCrashed(a, b, lastWrite)
        expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(inTrash(d, DAY_ROW), `${label}: out of the Trash`).toBe(false)
          expect(recordTrashes(d, DAY_ROW), `${label}: the record's Trash`).toBe(false)
          expect(childrenIn(d, DAY), `${label}: on its day`).toEqual([DAY_ROW])
        }
        same(a, b, 'after the rebuild')
      },
      [true, false],
    )
  }, 120_000)

  it("a day's one row, trashed here and put back outside Aleph, comes out of the Trash on both", async () => {
    await withDevices(
      (a, b) => {
        const before = savedTexts(a)
        trashBlock(a.ctx, DAY_ROW)
        settled(a)
        exchange([a, b])
        // The files and the trash file as they were before the delete.
        rebuiltFrom(a, before)
        expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(inTrash(d, DAY_ROW), `${label}: out of the Trash`).toBe(false)
          expect(recordTrashes(d, DAY_ROW), `${label}: the record's Trash`).toBe(false)
        }
        same(a, b, 'after the rebuild')
      },
      [true, false],
    )
  }, 120_000)

  it('a day trashed whole on the other computer, with a row made on it, both after the last save, comes back in the Trash after a crash', async () => {
    await withDevices(
      (a, b) => {
        const lastWrite = savedTexts(a)
        const day = getOrCreateDate(b.ctx, 2026, 10, 5).dayId
        const row = createBlock(b.ctx, 'Review the notes', null, day, 'a0').block.id
        trashBlock(b.ctx, day)
        takenThenCrashed(a, b, lastWrite)
        expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(inTrash(d, day), `${label}: the day in the Trash`).toBe(true)
          expect(childrenIn(d, day), `${label}: the row on it`).toEqual([row])
        }
        same(a, b, 'after the rebuild')
      },
      [true, false],
    )
  }, 120_000)
})

// The rows the files missed come back after a rebuild on the computer that
// writes them (backlog #2050). A row can reach that computer's index and the
// shared record in the second before Aleph stops there, before any save
// writes it; the next open rebuilds from files that never got it. The record
// still holds it (#2031), so the rebuild brings it back where the record
// places it, beside what the files changed meanwhile, and the next save
// writes it.
//
// In each case `a` writes the files and `b` doesn't. A crash is a rebuild from
// the text `a` last wrote, kept to that text's ids (`written`), as a rebuild
// that can't vouch for the old index keeps to Aleph's last write.

import { describe, expect, it } from 'vitest'
import { generateKeyBetween, present } from '@aleph/shared'
import { addPropertyValue } from '../services/block-properties.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { createPlacement, movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { idsIn } from '../local-state.js'
import { documentState } from './test-support.js'
import {
  exchange,
  indexHolds,
  loadsAsSaved,
  rebuiltFrom,
  recordsOnly,
  roundsToRest,
  savedTexts,
  settled,
  withDevices,
  type Device,
} from '../../../test-support/devices.js'
import { removed } from '../../../test-support/reload-harness.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { VALUE_GESTURES } from '../../../test-support/values-left.js'
import { DIRECTOR, HOME, PERSON, STEP } from '../../../test-support/writer-workspace.js'

type Texts = ReturnType<typeof savedTexts>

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
/** `a` built again from `texts`, kept to the ids of `lastWrite`, as a crash's rebuild keeps to Aleph's last write. */
const crashed = (a: Device, texts: Texts, lastWrite: Texts = texts) => {
  rebuiltFrom(a, texts, { written: idsIn(lastWrite.text) })
}

describe('the rows the files missed come back after a rebuild on the computer that writes them (#2050)', () => {
  it('a row taken from the other computer just before a crash comes back under its parent, in the files and on both computers, while a heading deleted outside stays deleted', async () => {
    await withDevices(
      (a, b) => {
        const heading = createBlock(a.ctx, 'Call the plumber', null, HOME, positionAfterLast(a.ctx.db, HOME)).block.id
        settled(a)
        exchange([a, b])
        const lastWrite = savedTexts(a)
        const row = createBlock(b.ctx, 'Buy oat milk', null, HOME, positionAfterLast(b.ctx.db, HOME)).block.id
        settled(b)
        a.doc.take()
        settled(a)
        expect(indexHolds(a, row), 'a takes the row').toBe(true)
        crashed(a, removed(heading)(lastWrite), lastWrite)
        expect(childrenIn(a, HOME), 'a: under Home after the rebuild').toContain(row)
        expect(savedTexts(a).text, 'a: the next save').toContain('Buy oat milk')
        exchange([a, b])
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(childrenIn(d, HOME), `${label}: the row under Home`).toContain(row)
          expect(listedIn(d, HOME), `${label}: the record's Home`).toContain(row)
          expect(listedIn(d, HOME), `${label}: the record's Home`).not.toContain(heading)
          expect(indexHolds(d, heading), `${label}: the heading`).toBe(false)
          expect(recordsOnly(d), label).toEqual([])
        }
        expect(childrenIn(a, HOME), 'the same order').toEqual(childrenIn(b, HOME))
      },
      [true, false],
    )
  }, 120_000)

  it('a row typed on the writer in the second before a crash comes back', async () => {
    await withDevices(
      (a, b) => {
        const lastWrite = savedTexts(a)
        const row = createBlock(a.ctx, 'Typed a second before the crash', null, HOME, positionAfterLast(a.ctx.db, HOME)).block.id
        // The translator writes its record, as its tick does within 25 ms.
        settled(a)
        crashed(a, lastWrite)
        expect(childrenIn(a, HOME), 'a: under Home after the rebuild').toContain(row)
        expect(savedTexts(a).text, 'a: the next save').toContain('Typed a second before the crash')
        exchange([a, b])
        expect(childrenIn(b, HOME), 'b: under Home').toContain(row)
        expect(recordsOnly(a), 'a').toEqual([])
        expect(recordsOnly(b), 'b').toEqual([])
      },
      [true, false],
    )
  }, 120_000)

  it('a row the other computer added under a heading deleted outside goes to the Trash', async () => {
    await withDevices(
      (a, b) => {
        const heading = createBlock(a.ctx, 'Call the plumber', null, HOME, positionAfterLast(a.ctx.db, HOME)).block.id
        settled(a)
        exchange([a, b])
        const lastWrite = savedTexts(a)
        const row = createBlock(b.ctx, 'Buy oat milk', null, heading, positionAfterLast(b.ctx.db, heading)).block.id
        settled(b)
        a.doc.take()
        settled(a)
        crashed(a, removed(heading)(lastWrite), lastWrite)
        expect(inTrash(a, row), 'a: the row in the Trash').toBe(true)
        expect(indexHolds(a, heading), 'a: the heading').toBe(false)
        exchange([a, b])
        expect(inTrash(b, row), 'b: the row in the Trash').toBe(true)
        expect(recordsOnly(a), 'a').toEqual([])
        expect(recordsOnly(b), 'b').toEqual([])
      },
      [true, false],
    )
  }, 120_000)

  it("a value's node comes back with the row whose field holds it", async () => {
    await withDevices(
      (a, b) => {
        const lastWrite = savedTexts(a)
        const row = createBlock(b.ctx, 'Call the plumber', null, HOME, positionAfterLast(b.ctx.db, HOME)).block.id
        const node = createBlock(b.ctx, '', null, null, generateKeyBetween(null, null)).block.id
        addPropertyValue(b.ctx, { id: `field-${row}`, blockId: row, propertyId: DIRECTOR }, '', node)
        updateBlock(b.ctx, node, 'Ana Lima', null)
        settled(b)
        a.doc.take()
        settled(a)
        expect(indexHolds(a, node), 'a takes the node').toBe(true)
        crashed(a, lastWrite)
        expect(indexHolds(a, row), 'a: the row').toBe(true)
        expect(indexHolds(a, node), 'a: the node').toBe(true)
        const values = a.ctx.db
          .prepare('SELECT v.ref_block_id FROM block_property_values v JOIN block_properties p ON p.id = v.property_id WHERE p.block_id = ?')
          .pluck()
          .all(row)
        expect(values, "a: the row's value").toContain(node)
        expect(savedTexts(a).text, 'a: the next save').toContain('Ana Lima')
        exchange([a, b])
        expect(recordsOnly(a), 'a').toEqual([])
        expect(recordsOnly(b), 'b').toEqual([])
      },
      [true, false],
    )
  }, 120_000)

  it('a row the files hold, placed a second time under a row that comes back, stands in both places on both computers', async () => {
    await withDevices(
      (a, b) => {
        const heading = createBlock(a.ctx, 'Call the plumber', null, HOME, positionAfterLast(a.ctx.db, HOME)).block.id
        settled(a)
        exchange([a, b])
        const lastWrite = savedTexts(a)
        const row = createBlock(b.ctx, 'This week', null, HOME, positionAfterLast(b.ctx.db, HOME)).block.id
        createPlacement(b.ctx, heading, row, positionAfterLast(b.ctx.db, row))
        settled(b)
        a.doc.take()
        settled(a)
        crashed(a, lastWrite)
        expect(childrenIn(a, row), 'a: the second place').toContain(heading)
        expect(childrenIn(a, HOME), 'a: the first place').toContain(heading)
        exchange([a, b])
        for (const d of [a, b]) {
          const label = d === a ? 'a' : 'b'
          expect(childrenIn(d, row), `${label}: under the row`).toContain(heading)
          expect(childrenIn(d, HOME), `${label}: under Home`).toContain(heading)
          expect(listedIn(d, row), `${label}: the record's list of the row`).toContain(heading)
          expect(recordsOnly(d), label).toEqual([])
        }
        expect(childrenIn(a, row), 'the same row').toEqual(childrenIn(b, row))
        expect(childrenIn(a, HOME), 'the same Home').toEqual(childrenIn(b, HOME))
      },
      [true, false],
    )
  }, 120_000)

  it('a row the files hold, moved under a row that comes back, stays where the files place it, on both computers', async () => {
    await withDevices(
      (a, b) => {
        const heading = createBlock(a.ctx, 'Call the plumber', null, HOME, positionAfterLast(a.ctx.db, HOME)).block.id
        settled(a)
        exchange([a, b])
        const lastWrite = savedTexts(a)
        const row = createBlock(b.ctx, 'This week', null, HOME, positionAfterLast(b.ctx.db, HOME)).block.id
        // A row of its own stays under it; with none, `devices-rebuild-settles.test.ts` holds it (#2126).
        createBlock(b.ctx, 'Water the ferns', null, row, positionAfterLast(b.ctx.db, row))
        movePlacement(b.ctx, placementIn(b, heading, HOME), row, positionAfterLast(b.ctx.db, row))
        settled(b)
        a.doc.take()
        settled(a)
        crashed(a, lastWrite)
        expect(childrenIn(a, HOME), 'a: under Home, as the files have it').toContain(heading)
        expect(childrenIn(a, row), 'a: not under the row').not.toContain(heading)
        exchange([a, b])
        for (const d of [a, b]) expect(recordsOnly(d), d === a ? 'a' : 'b').toEqual([])
        expect(childrenIn(a, row), 'the same row').toEqual(childrenIn(b, row))
        expect(childrenIn(a, HOME), 'the same Home').toEqual(childrenIn(b, HOME))
      },
      [true, false],
    )
  }, 120_000)

  it('a node the files write nowhere among what they missed goes from both records', async () => {
    await withDevices(
      (a, b) => {
        const lastWrite = savedTexts(a)
        // A value made on the + row and left empty: a node with no text and no place, held by nothing.
        const node = present(VALUE_GESTURES[0]).run(a.ctx, { row: STEP, field: DIRECTOR, picked: PERSON })
        settled(a)
        expect(indexHolds(a, node), 'a holds the node').toBe(true)
        crashed(a, lastWrite)
        exchange([a, b])
        for (const d of [a, b]) expect(documentState(d.doc.store).blocks[node], d === a ? 'a' : 'b').toBeUndefined()
      },
      [true, false],
    )
  }, 120_000)
})

// A case that starts from a row only the writer's own load makes has nothing to start from on the other computer.
const LEFT_OUT = ['after a value takes children, loses them, and is shared']

describe('what comes back is what a load of the files the next save writes reads, and both computers rest (#2050, #2126)', () => {
  it.each(SCENARIOS.filter(([name]) => !LEFT_OUT.some((start) => name.startsWith(start))))(
    "after the writer's case %s on the other computer, and a crash, the files read back as the index and both computers rest",
    async (_name, run) => {
      await withDevices(
        (a, b) => {
          const lastWrite = savedTexts(a)
          run(b.ctx, () => {
            b.clock.now += 60_000
            settled(b)
          })
          settled(b)
          a.doc.take()
          settled(a)
          // What a load reads otherwise already after the take, which the crash plays no part in.
          const taken = new Set(loadsAsSaved(a.ctx.db))
          crashed(a, lastWrite)
          // A tag's bindings and the Library's filing among them (#2050).
          expect(loadsAsSaved(a.ctx.db).filter((line) => !taken.has(line))).toEqual([])
          // A day emptied, trashed or brought back among them (#2126).
          expect(roundsToRest([a, b]), 'rounds before both rest').toBeLessThanOrEqual(2)
        },
        [true, false],
      )
    },
    120_000,
  )
})

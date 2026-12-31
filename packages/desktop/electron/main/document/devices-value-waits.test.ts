// A field's value whose node comes after the row that holds it (backlog #2128,
// docs/plans/value-waits-for-its-node.md): the holder's record and the node's lie in two buckets of the log, and
// either can arrive first. The value waits in the shared record on every computer, through a restart, a rebuild and
// a take that lands in steps, and stands in its field on both once the node is in. A node the document deleted for
// good waits for nothing: it still leaves every field that named it (`devices.test.ts`, EA15b part 7).

import { describe, expect, it } from 'vitest'
import { bucketOf } from '@aleph/shared'
import { addPropertyValue } from '../services/block-properties.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { trashBlock } from '../services/trash.js'
import { deleteForGood } from '../services/trash-view.js'
import { readWaitingValues } from './waiting-values.js'
import { exchange, halfOnly, indexHolds, rebuiltFrom, restarted, same, savedTexts, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { importAsJob } from '../../../test-support/take-job.js'
import { DIRECTOR, PROJECT, valueBlockOf } from '../../../test-support/writer-workspace.js'

const valueOf = (d: Device, holder: string) => (valueBlockOf(d.ctx.db, holder) as string | undefined) ?? null
const places = (d: Device, id: string) => d.ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(id) as string[]
const contentOf = (d: Device, id: string) => d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string

/** Four rows both computers hold, one of which holds the value. */
function holders(a: Device, b: Device): string[] {
  const rows = ['Film 1', 'Film 2', 'Film 3', 'Film 4'].map((text) => createBlock(a.ctx, text, null, PROJECT, positionAfterLast(a.ctx.db, PROJECT)).block.id)
  settled(a)
  exchange([a, b])
  return rows
}

/** A value typed on `a` in the field of one of `rows`, whose node lies in another bucket than its holder: the two travel apart. */
function valueApart(a: Device, rows: readonly string[]): { holder: string; node: string } {
  for (const holder of rows) {
    addPropertyValue(a.ctx, { id: 'held', blockId: holder, propertyId: DIRECTOR }, 'Ada Lind', null)
    const node = valueBlockOf(a.ctx.db, holder)
    if (bucketOf(node, a.doc.store.n) !== bucketOf(holder, a.doc.store.n)) {
      settled(a)
      return { holder, node }
    }
  }
  throw new Error('no value landed in a bucket of its own')
}

/** What `d` keeps waiting: each holder and the blocks its values wait for. */
const waiting = (d: Device) => readWaitingValues(d.doc.store)

/** The value stands in its field on both, its node in no list, nothing waits, and the two computers read alike. */
function standsOnBoth(a: Device, b: Device, holder: string, node: string): void {
  expect([valueOf(a, holder), valueOf(b, holder)], 'the value in its field, on both').toEqual([node, node])
  expect([places(a, node), places(b, node)]).toEqual([[], []])
  expect(waiting(b).size, 'nothing waits any more').toBe(0)
  same(a, b, 'once the rest is in')
}

for (const writes of [
  [true, false],
  [false, true],
] as const) {
  describe(`a field's value taken apart from its holder, by ${writes[1] ? 'the computer that writes the files' : 'one that doesn’t'}`, () => {
    it('the value’s block late: it stands in its field on both once it comes', async () => {
      await withDevices((a, b) => {
        const { holder, node } = valueApart(a, holders(a, b))
        const theRest = halfOnly(a, node)
        exchange([a, b])
        expect(waiting(b)).toEqual(new Map([[holder, [node]]]))
        expect(valueOf(a, holder), 'the first computer’s field keeps it').toBe(node)
        expect(indexHolds(b, node)).toBe(false)
        theRest()
        exchange([a, b])
        standsOnBoth(a, b, holder, node)
      }, writes)
    })

    it('the holder late: right on both', async () => {
      await withDevices((a, b) => {
        const { holder, node } = valueApart(a, holders(a, b))
        const theRest = halfOnly(a, holder)
        exchange([a, b])
        theRest()
        exchange([a, b])
        expect([valueOf(a, holder), valueOf(b, holder)]).toEqual([node, node])
        expect(waiting(b).size).toBe(0)
        same(a, b, 'once the rest is in')
      }, writes)
    })

    it('a restart between the halves, the holder edited after it', async () => {
      await withDevices((a, b) => {
        const { holder, node } = valueApart(a, holders(a, b))
        const theRest = halfOnly(a, node)
        b.doc.take()
        settled(b)
        restarted(b)
        expect(waiting(b)).toEqual(new Map([[holder, [node]]]))
        updateBlock(b.ctx, holder, 'Watch on Sunday', null)
        settled(b)
        exchange([a, b])
        expect(valueOf(a, holder), 'the first computer’s field keeps it').toBe(node)
        theRest()
        exchange([a, b])
        standsOnBoth(a, b, holder, node)
        expect([contentOf(a, holder), contentOf(b, holder)]).toEqual(['Watch on Sunday', 'Watch on Sunday'])
      }, writes)
    })

    it('a rebuild between the halves', async () => {
      await withDevices((a, b) => {
        const { holder, node } = valueApart(a, holders(a, b))
        const theRest = halfOnly(a, node)
        b.doc.take()
        settled(b)
        expect(waiting(b)).toEqual(new Map([[holder, [node]]]))
        rebuiltFrom(b, savedTexts(b))
        expect(waiting(b)).toEqual(new Map([[holder, [node]]]))
        exchange([a, b])
        expect(valueOf(a, holder), 'the first computer’s field keeps it').toBe(node)
        theRest()
        exchange([a, b])
        standsOnBoth(a, b, holder, node)
      }, writes)
    })

    it('a take landing in steps, the value’s block later', async () => {
      await withDevices((a, b) => {
        const { holder, node } = valueApart(a, holders(a, b))
        const theRest = halfOnly(a, node)
        expect(importAsJob(b)).toBe(true)
        expect(b.doc.beginTakeApply()).toBe(true)
        while (!b.doc.takeStep(1, 0).done);
        settled(b)
        expect(waiting(b)).toEqual(new Map([[holder, [node]]]))
        exchange([a, b])
        expect(valueOf(a, holder), 'the first computer’s field keeps it').toBe(node)
        theRest()
        exchange([a, b])
        standsOnBoth(a, b, holder, node)
      }, writes)
    })
  })
}

describe('a holder that goes while its value waits', () => {
  it('a holder deleted for good while its value waits leaves nothing behind', async () => {
    await withDevices(
      (a, b) => {
        const { holder, node } = valueApart(a, holders(a, b))
        const theRest = halfOnly(a, node)
        b.doc.take()
        settled(b)
        trashBlock(a.ctx, holder)
        deleteForGood(a.ctx, [holder])
        settled(a)
        exchange([a, b])
        theRest()
        exchange([a, b])
        expect([indexHolds(a, holder), indexHolds(b, holder)]).toEqual([false, false])
        expect(waiting(b).size).toBe(0)
        same(a, b, 'once the rest is in')
      },
      [true, false],
    )
  })
})

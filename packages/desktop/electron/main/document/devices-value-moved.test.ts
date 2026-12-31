// A value moved from one row's field to another's on one computer, taken by the other in halves (backlog #2120,
// docs/plans/value-moved-in-halves.md). The two rows' records lie in different buckets, so the removal from the first
// field can arrive before the addition to the second, and between the two the value's node stands in no field. On a
// computer that doesn't write the files it waits in #2100's set through a restart, a rebuild and a take landing in
// steps. On the computer that writes the files it is filed in the Library meanwhile (#1875), and that entry goes once
// the second field holds it. Two sessions and a restart: `../open-waiting-place-session.test.ts`.

import { describe, expect, it } from 'vitest'
import { LIBRARY_BLOCK_ID, bucketOf, generateKeyBetween, present } from '@aleph/shared'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { addPropertyValue } from '../services/block-properties.js'
import { removeValue } from '../services/value-removal.js'
import { readInterim, readUnplaced } from './unplaced.js'
import { exchange, halfOnly, rebuiltFrom, restarted, same, savedTexts, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { importAsJob } from '../../../test-support/take-job.js'
import { DIRECTOR, PROJECT } from '../../../test-support/writer-workspace.js'

const places = (d: Device, id: string) => d.ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(id) as string[]
const holds = (d: Device, id: string) => d.ctx.db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
const bucket = (d: Device, id: string) => bucketOf(id, d.doc.store.n)
/** The rows whose fields hold `node`. */
const holdersOf = (d: Device, node: string) =>
  d.ctx.db
    .prepare('SELECT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ?')
    .pluck()
    .all(node) as string[]
/** The id of the value `holder`'s field holds. */
const valueIdOn = (d: Device, holder: string) =>
  d.ctx.db
    .prepare('SELECT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ?')
    .pluck()
    .get(holder) as string

/** Two films under PROJECT in different buckets, the first holding a director typed in its field, in a bucket of its own; both computers hold them. */
function filmsApart(a: Device, b: Device): { from: string; to: string; node: string } {
  const films: string[] = []
  for (let i = 1; i <= 12; i++) films.push(createBlock(a.ctx, `Film ${String(i)}`, null, PROJECT, positionAfterLast(a.ctx.db, PROJECT)).block.id)
  const from = present(films[0])
  const to = present(films.find((f) => bucket(a, f) !== bucket(a, from)))
  let node = ''
  for (let tries = 0; tries < 20 && (node === '' || bucket(a, node) === bucket(a, from) || bucket(a, node) === bucket(a, to)); tries++) {
    node = createBlock(a.ctx, '', null, null, generateKeyBetween(null, null)).block.id
  }
  addPropertyValue(a.ctx, { id: `field-${from}`, blockId: from, propertyId: DIRECTOR }, '', node)
  updateBlock(a.ctx, node, 'Ada Lind', null)
  settled(a)
  exchange([a, b])
  expect(holdersOf(b, node)).toEqual([from])
  a.clock.now += 60_000
  return { from, to, node }
}

/** On `a`, the director moved as a person moves it: picked in the second film's field, then taken out of the first's. */
function moved(a: Device, from: string, to: string, node: string): void {
  addPropertyValue(a.ctx, { id: `field-${to}`, blockId: to, propertyId: DIRECTOR }, '', node)
  removeValue(a.ctx, valueIdOn(a, from), true)
  settled(a)
  expect(holdersOf(a, node)).toEqual([to])
}

/** Once the rest is in: the director stands in the second film's field on both, and nowhere else. */
function whole(a: Device, b: Device, to: string, node: string): void {
  expect([holdersOf(a, node), holdersOf(b, node)]).toEqual([[to], [to]])
  expect([places(a, node), places(b, node)]).toEqual([[], []])
  expect(readUnplaced(b.doc.store)).toEqual([])
  expect(readInterim(b.doc.store)).toEqual([])
  same(a, b, 'once the rest is in')
}

for (const writes of [
  [true, false],
  [false, true],
] as const) {
  const taker = writes[1] ? 'the computer that writes the files' : 'one that doesn’t'
  describe(`a value moved between two films' fields, taken in halves by ${taker}`, () => {
    it('the removal first, a restart between', async () => {
      await withDevices((a, b) => {
        const { from, to, node } = filmsApart(a, b)
        moved(a, from, to, node)
        const theRest = halfOnly(a, to)
        b.doc.take()
        settled(b)
        expect(holdersOf(b, node)).toEqual([])
        // The writer has filed it in the Library; the other keeps it waiting.
        expect([places(b, node), readUnplaced(b.doc.store)]).toEqual(writes[1] ? [[LIBRARY_BLOCK_ID], []] : [[], [node]])
        expect(readInterim(b.doc.store)).toEqual(writes[1] ? [node] : [])
        restarted(b)
        // The entry is still known as interim after the restart.
        expect(readInterim(b.doc.store)).toEqual(writes[1] ? [node] : [])
        exchange([a, b])
        expect([holds(a, node), holds(b, node)]).toEqual([true, true])
        theRest()
        exchange([a, b])
        whole(a, b, to, node)
      }, writes)
    })

    it('the removal first, with no restart', async () => {
      await withDevices((a, b) => {
        const { from, to, node } = filmsApart(a, b)
        moved(a, from, to, node)
        const theRest = halfOnly(a, to)
        b.doc.take()
        settled(b)
        expect(holdersOf(b, node)).toEqual([])
        exchange([a, b])
        theRest()
        exchange([a, b])
        whole(a, b, to, node)
      }, writes)
    })

    it('the addition first', async () => {
      await withDevices((a, b) => {
        const { from, to, node } = filmsApart(a, b)
        moved(a, from, to, node)
        const theRest = halfOnly(a, from)
        b.doc.take()
        settled(b)
        expect(holdersOf(b, node).sort()).toEqual([from, to].sort())
        restarted(b)
        exchange([a, b])
        theRest()
        exchange([a, b])
        whole(a, b, to, node)
      }, writes)
    })
  })
}

describe('a value moved between two films’ fields, taken in halves by a computer that doesn’t write the files', () => {
  it('the removal first, a restart, then the taker takes the role before the rest', async () => {
    await withDevices(
      (a, b) => {
        const { from, to, node } = filmsApart(a, b)
        moved(a, from, to, node)
        const theRest = halfOnly(a, to)
        b.doc.take()
        settled(b)
        restarted(b)
        b.role.writes = true
        a.role.writes = false
        expect(b.doc.settleOwed()).toBe(true)
        settled(b)
        expect(places(b, node)).toEqual([LIBRARY_BLOCK_ID])
        expect(readInterim(b.doc.store)).toEqual([node])
        theRest()
        exchange([a, b])
        whole(a, b, to, node)
      },
      [true, false],
    )
  })

  it('the removal first, a rebuild between that reads the document into the new index', async () => {
    await withDevices(
      (a, b) => {
        const { from, to, node } = filmsApart(a, b)
        moved(a, from, to, node)
        const theRest = halfOnly(a, to)
        b.doc.take()
        settled(b)
        // The session reads the document in while a block waits (`documentAhead`).
        rebuiltFrom(b, savedTexts(b), { intoIndex: true })
        exchange([a, b])
        expect([holds(a, node), holds(b, node)]).toEqual([true, true])
        theRest()
        exchange([a, b])
        whole(a, b, to, node)
      },
      [true, false],
    )
  })

  it('the removal first, in a take landing in steps', async () => {
    await withDevices(
      (a, b) => {
        const { from, to, node } = filmsApart(a, b)
        moved(a, from, to, node)
        const theRest = halfOnly(a, to)
        expect(importAsJob(b)).toBe(true)
        expect(b.doc.beginTakeApply()).toBe(true)
        while (!b.doc.takeStep(1, 0).done);
        settled(b)
        expect(readUnplaced(b.doc.store)).toEqual([node])
        exchange([a, b])
        theRest()
        exchange([a, b])
        whole(a, b, to, node)
      },
      [true, false],
    )
  })
})

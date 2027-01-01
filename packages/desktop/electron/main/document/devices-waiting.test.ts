// A list entry waiting for its block (backlog #111, docs/plans/waiting-entries.md):
// another device's list can name a block whose record hasn't come yet, when
// its log brought the list's bucket before the block's. The index writes the
// list without the entry and waits for the import that brings the block. An
// edit to that list meanwhile keeps the entry in the document, so no computer
// loses the row.

import { describe, expect, it } from 'vitest'
import { HOME_BLOCK_ID, bucketOf, hostTimeZone, present } from '@aleph/shared'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { listIn } from './doc-read.js'
import { WorkspaceDocument } from './document.js'
import { withWaiting } from './list-set.js'
import type { DocumentRecord } from './folder.js'
import { exchange, same, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { importAsJob } from '../../../test-support/take-job.js'

/** The blocks `d`'s document lists under `parent`, in order. */
const docList = (d: Device, parent: string): string[] => listIn(d.doc.store.doc(bucketOf(parent, d.doc.store.n)), parent).map((e) => e.b)

/** The blocks `d`'s index places under `parent`, in order. */
const indexList = (d: Device, parent: string): string[] =>
  d.ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(parent) as string[]

/** A row made on `d` at the end of Home whose bucket is not Home's: its record and Home's list travel apart. */
function rowApart(d: Device, text: string): string {
  for (let tries = 0; tries < 20; tries++) {
    const id = createBlock(d.ctx, text, null, HOME_BLOCK_ID, positionAfterLast(d.ctx.db, HOME_BLOCK_ID)).block.id
    if (bucketOf(id, d.doc.store.n) !== bucketOf(HOME_BLOCK_ID, d.doc.store.n)) return id
  }
  throw new Error('no row landed in a bucket of its own')
}

/**
 * `a`'s log written again without the records of `held`, as a log the other
 * computer read before the rest of it came; the records held back, to append
 * once it should come.
 */
function holdBack(a: Device, held: number): DocumentRecord[] {
  const logs = a.doc.folder.logs()
  const log = present(logs[logs.length - 1])
  const read = a.doc.folder.readLog(log.path)
  const kept = read.records.filter(([b]) => b !== held)
  const back = read.records.filter(([b]) => b === held)
  a.doc.folder.removeLog(log.path)
  a.doc.folder.append(kept, a.clock.now, hostTimeZone(), read.seed)
  return back
}

/** What waits for `d` taken as a large take is: imported apart, then landed a step at a time. */
function takeInSteps(d: Device): void {
  expect(importAsJob(d)).toBe(true)
  expect(d.doc.beginTakeApply()).toBe(true)
  while (!d.doc.takeStep(1, 0).done);
}

describe('a list entry waiting for its block (#111)', () => {
  it('stays in the document through an edit to its list, and its row lands on both computers', async () => {
    await withDevices(async (a, b) => {
      const row = rowApart(a, 'A row made on the first computer')
      settled(a)
      const back = holdBack(a, bucketOf(row, a.doc.store.n))
      expect(back.length).toBeGreaterThan(0)

      // b takes Home's list before the row: the index waits for it, the document keeps it.
      b.doc.take()
      settled(b)
      expect(indexList(b, HOME_BLOCK_ID)).not.toContain(row)
      expect(docList(b, HOME_BLOCK_ID)).toContain(row)

      // An edit to Home's list on b, meanwhile.
      b.clock.now += 60_000
      const mine = createBlock(b.ctx, 'A row made on the second computer', null, HOME_BLOCK_ID, positionAfterLast(b.ctx.db, HOME_BLOCK_ID)).block.id
      settled(b)
      expect(docList(b, HOME_BLOCK_ID)).toContain(row)
      expect(docList(b, HOME_BLOCK_ID)).toContain(mine)

      // The row's record comes: both computers hold both rows under Home.
      a.doc.folder.append(back, a.clock.now, hostTimeZone(), null)
      exchange([a, b])
      for (const d of [a, b]) {
        expect(indexList(d, HOME_BLOCK_ID)).toContain(row)
        expect(indexList(d, HOME_BLOCK_ID)).toContain(mine)
      }
      same(a, b, 'after')
    })
  })

  it('keeps waiting past a restart: the edit keeps the entry, and the row lands in its place', async () => {
    await withDevices(async (a, b) => {
      const row = rowApart(a, 'A row made on the first computer')
      settled(a)
      const back = holdBack(a, bucketOf(row, a.doc.store.n))
      b.doc.take()
      settled(b)
      expect(docList(b, HOME_BLOCK_ID)).toContain(row)

      // b quits and opens again, its index and document as they were.
      const folder = b.doc.folder.folder
      b.doc.close()
      b.doc = new WorkspaceDocument(b.ctx.db, {
        dir: present(b.dir),
        folder,
        zone: hostTimeZone(),
        later: () => {},
        now: () => b.clock.now,
        writes: () => b.role.writes,
      })
      b.doc.open()
      b.doc.settle()

      b.clock.now += 60_000
      const mine = createBlock(b.ctx, 'A row made on the second computer', null, HOME_BLOCK_ID, positionAfterLast(b.ctx.db, HOME_BLOCK_ID)).block.id
      settled(b)
      expect(docList(b, HOME_BLOCK_ID)).toContain(row)

      a.doc.folder.append(back, a.clock.now, hostTimeZone(), null)
      exchange([a, b])
      for (const d of [a, b]) {
        expect(indexList(d, HOME_BLOCK_ID)).toContain(row)
        expect(indexList(d, HOME_BLOCK_ID)).toContain(mine)
      }
      same(a, b, 'after')
    })
  })

  it.each([
    ['at once', false],
    ['in steps', true],
  ])('stays when the same take makes its list, taken %s', async (_, steps) => {
    await withDevices((a, b) => {
      const add = (text: string, parent: string): string => createBlock(a.ctx, text, null, parent, positionAfterLast(a.ctx.db, parent)).block.id
      const list = add('Packing list', HOME_BLOCK_ID)
      const used = [HOME_BLOCK_ID, list, add('The tent', list)].map((id) => bucketOf(id, a.doc.store.n))
      let later = ''
      for (let tries = 0; tries < 40 && later === ''; tries++) {
        const id = add('The maps', list)
        if (!used.includes(bucketOf(id, a.doc.store.n))) later = id
      }
      settled(a)
      const back = holdBack(a, bucketOf(later, a.doc.store.n))
      if (steps) takeInSteps(b)
      else b.doc.take()
      settled(b)
      expect(indexList(b, list)).not.toContain(later)
      expect(docList(b, list)).toContain(later)
      a.doc.folder.append(back, a.clock.now, hostTimeZone(), null)
      exchange([a, b])
      for (const d of [a, b]) expect(indexList(d, list)).toContain(later)
      same(a, b, 'after the row came')
    })
  })
})

describe("withWaiting, the waiting entries in the index's list (#111)", () => {
  const e = (b: string) => ({ b })
  const waits = (b: string) => b.startsWith('w')

  it('puts each waiting entry after the one it follows in the document, or first', () => {
    expect(withWaiting([e('w1'), e('x'), e('w2'), e('y')], [e('x'), e('y'), e('z')], waits).map((x) => x.b)).toEqual(['w1', 'x', 'w2', 'y', 'z'])
  })

  it('follows the nearest entry the index still holds, past one it took out', () => {
    expect(withWaiting([e('x'), e('gone'), e('w1')], [e('x'), e('z')], waits).map((x) => x.b)).toEqual(['x', 'w1', 'z'])
  })

  it('leaves out an entry gone from the index that waits for nothing', () => {
    expect(withWaiting([e('x'), e('gone')], [e('x')], waits).map((x) => x.b)).toEqual(['x'])
  })
})

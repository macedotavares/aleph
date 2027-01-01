// A node shared on another of a person's computers, as a take brings it (docs/plans/shared-node.md, D11, as built;
// backlog #2038). The workspace's document keeps no record of a shared block, so the sharing computer's log carries
// the share as records deleted, with the room's row. A take that wrote those deletes dropped the node's rows as rows
// gone for good. The take now writes the room first and moves the node's home (`adopt-shared.ts`), in one pass and in
// a landing in parts, where the room goes in the first part and the Trash's entries may come in a later one.

import { describe, expect, it } from 'vitest'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { dropSharedNode } from '../services/kept-copy.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { trashBlock } from '../services/trash.js'
import { DocumentSide } from './document-side.js'
import { importAsJob } from '../../../test-support/take-job.js'
import { exchange, indexHolds, same, settled, withDevices, type Device } from '../../../test-support/devices.js'

const ROOM: SharedRoom = { room: 'ab'.repeat(32), relay: 'wss://relay.example', openedAt: '2026-12-26T10:00:00.000Z', owner: null, theirs: false, stay: 0 }

const row = (d: Device, text: string, parent: string): string => createBlock(d.ctx, text, null, parent, positionAfterLast(d.ctx.db, parent)).block.id
const ids = (d: Device, sql: string, ...args: string[]): string[] =>
  d.ctx.db
    .prepare(sql)
    .pluck()
    .all(...args) as string[]
const parentsOf = (d: Device, id: string): string[] => ids(d, 'SELECT parent_id FROM placements WHERE block_id = ? ORDER BY parent_id', id)
const sharedBlocksOf = (d: Device, node: string): string[] => ids(d, 'SELECT block_id FROM shared_blocks WHERE node_id = ? ORDER BY block_id', node)
const inTrash = (d: Device, id: string): boolean => ids(d, 'SELECT block_id FROM trash WHERE block_id = ?', id).length > 0
const recorded = (d: Device, id: string): boolean => new DocumentSide(d.doc.store).record(id) !== null

/** The take that waits on `d`, landed in one pass, or imported as the jobs process does and landed one id a step. */
function take(d: Device, steps: boolean): void {
  if (steps) {
    expect(importAsJob(d)).toBe(true)
    expect(d.doc.beginTakeApply()).toBe(true)
    while (!d.doc.takeStep(1, 0).done);
  } else {
    expect(d.doc.take()).not.toBeNull()
  }
  settled(d)
}

describe('a node another of the person’s computers shared, as a take brings it', () => {
  it.each([
    ['one pass', false],
    ['steps', true],
  ])('keeps its rows under the Shared node, and a row in the Trash stays the workspace’s own, in %s', async (_how, steps) => {
    await withDevices((a, b) => {
      const node = row(a, 'Trip to the coast', HOME_BLOCK_ID)
      const ferry = row(a, 'Book the ferry', node)
      const timetable = row(a, 'Check the timetable', ferry)
      const tent = row(a, 'Pack the tent', node)
      settled(a)
      exchange([a, b])
      expect([node, ferry, timetable, tent].map((id) => indexHolds(b, id))).toEqual([true, true, true, true])

      // The first computer bins a row, then shares the node: one stretch of its log carries both.
      trashBlock(a.ctx, tent)
      asSharing(a.ctx.db, () => moveHomeToShared(a.ctx, node, ROOM))
      settled(a)
      expect([recorded(a, node), recorded(a, ferry), recorded(a, timetable), recorded(a, tent)]).toEqual([false, false, false, true])

      take(b, steps)
      // The second computer holds the node as a shared one, with its room.
      expect([node, ferry, timetable, tent].map((id) => indexHolds(b, id))).toEqual([true, true, true, true])
      expect(parentsOf(b, node)).toContain(SHARED_BLOCK_ID)
      expect(sharedRoomOf(b.ctx.db, node)).toEqual(ROOM)
      expect(sharedBlocksOf(b, node)).toEqual([node, ferry, timetable].sort())
      // The binned row is in its Trash, in no shared node, and the workspace's document goes on keeping its record.
      expect(inTrash(b, tent)).toBe(true)
      expect(recorded(b, tent)).toBe(true)

      exchange([a, b])
      expect([recorded(a, tent), recorded(b, tent)]).toEqual([true, true])
      expect([recorded(a, ferry), recorded(b, ferry)]).toEqual([false, false])
      same(a, b, 'after the share')
    })
  })

  // A node someone else shared, which ended on one of the person's computers (docs/plans/kept-copy.md, step 3): that
  // computer made the copy and dropped the node, so its log carries the room deleted. The other computer marks the node
  // `ended` and keeps its rows and its room's row, which its sharing reads to ask the relay why and make the same copy.
  it.each([
    ['one pass', false],
    ['steps', true],
  ])('marks a node someone else shared ended when its room goes, and moves none of its rows, in %s', async (_how, steps) => {
    await withDevices((a, b) => {
      const theirs: SharedRoom = { ...ROOM, theirs: true }
      const node = row(a, 'Trip to the coast', HOME_BLOCK_ID)
      const ferry = row(a, 'Book the ferry', node)
      settled(a)
      exchange([a, b])
      asSharing(a.ctx.db, () => moveHomeToShared(a.ctx, node, theirs))
      settled(a)
      take(b, steps)
      expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())

      asSharing(a.ctx.db, () => {
        a.ctx.db.transaction(() => {
          dropSharedNode(a.ctx, node)
        })()
      })
      settled(a)
      expect(sharedRoomOf(a.ctx.db, node)).toBeNull()
      take(b, steps)
      expect(ids(b, 'SELECT state FROM shared_nodes WHERE node_id = ?', node)).toEqual(['ended'])
      expect(sharedRoomOf(b.ctx.db, node)).toEqual(theirs)
      expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())
      expect(parentsOf(b, node)).toContain(SHARED_BLOCK_ID)
      expect([node, ferry].map((id) => [recorded(b, id), inTrash(b, id)])).toEqual([
        [false, false],
        [false, false],
      ])
    })
  })
})

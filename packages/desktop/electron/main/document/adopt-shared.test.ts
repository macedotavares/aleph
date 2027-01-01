// A node shared on another of a person's computers, as a take brings it (docs/plans/shared-node.md, D11, as built;
// backlog #2038). The workspace's document keeps no record of a shared block, so the sharing computer's log carries
// the share as records deleted, with the room's row. A take that wrote those deletes dropped the node's rows as rows
// gone for good. The take now writes the room first and moves the node's home (`adopt-shared.ts`), in one pass and in
// a landing in parts, where the room goes in the first part and the Trash's entries may come in a later one.

import { describe, expect, it } from 'vitest'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { endStay, holdStay, sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { dropSharedNode } from '../services/kept-copy.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeFromShared, moveHomeToShared } from '../services/shared-home.js'
import { trashBlock } from '../services/trash.js'
import { markEnded } from '../sharing/manifest.js'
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
})

// What a take does with a node whose stays it names (docs/plans/accepted-stay.md, R4): one case for each line of the
// rule's table, and the first three again with the take landing one id a step. The person's computers tell each other
// by stay, in `shared_stays` and `shared_stays_ended`, and the room's row is each computer's own. Only a mark ends a
// stay: a stay's row missing from the document ends nothing.
describe('the stays of a node, as a take brings them', () => {
  const OTHER: SharedRoom = { ...ROOM, room: 'cd'.repeat(32), openedAt: '2026-12-28T09:00:00.000Z' }
  const THEIRS: SharedRoom = { ...ROOM, owner: 'ef'.repeat(32), theirs: true, stay: 1 }
  const state = (d: Device, node: string): string[] => ids(d, 'SELECT state FROM shared_nodes WHERE node_id = ?', node)
  /** The stays and the marks `d` holds of `node`, by room and number: what the workspace's document carries between computers. */
  const staysOf = (d: Device, node: string): unknown[] => [
    ...d.ctx.db.prepare('SELECT room, stay, relay, opened_at, owner, theirs FROM shared_stays WHERE node_id = ? ORDER BY room, stay').all(node),
    ...d.ctx.db.prepare('SELECT room, stay, by_choice FROM shared_stays_ended WHERE node_id = ? ORDER BY room, stay').all(node),
  ]
  /** The second computer holds the stays and marks of `node` the first does, each stay a number. */
  const carried = (a: Device, b: Device, node: string): void => {
    expect(staysOf(b, node)).toEqual(staysOf(a, node))
    expect(staysOf(b, node).every((one) => typeof (one as { stay: unknown }).stay === 'number')).toBe(true)
  }
  /** `change` as one write of `d`'s index, with the shared node's guard lifted, then settled into its log. */
  const write = (d: Device, change: () => void): void => {
    asSharing(d.ctx.db, () => {
      d.ctx.db.transaction(change)()
    })
    settled(d)
  }

  /** A node of two rows on both computers, shared on the first in `room`, and taken by the second in one pass. */
  function sharedOnBoth(a: Device, b: Device, room: SharedRoom): { node: string; ferry: string } {
    const node = row(a, 'Trip plan', HOME_BLOCK_ID)
    const ferry = row(a, 'Book the ferry', node)
    settled(a)
    exchange([a, b])
    write(a, () => moveHomeToShared(a.ctx, node, room))
    take(b, false)
    expect(sharedRoomOf(b.ctx.db, node)).toEqual(room)
    expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())
    return { node, ferry }
  }

  it.each([
    ['one pass', false],
    ['steps', true],
  ])('with no room in the index, writes the room from the stay the node is in now and adopts the node, in %s', async (_how, steps) => {
    await withDevices((a, b) => {
      const node = row(a, 'Trip plan', HOME_BLOCK_ID)
      const ferry = row(a, 'Book the ferry', node)
      settled(a)
      exchange([a, b])
      // A stay of an older room, which ended, and the node shared since in a room of its own.
      write(a, () => {
        holdStay(a.ctx.db, node, OTHER)
        endStay(a.ctx.db, node, OTHER.room, 0, true)
        a.ctx.db.prepare('DELETE FROM shared_rooms WHERE node_id = ?').run(node)
        moveHomeToShared(a.ctx, node, ROOM)
      })
      take(b, steps)
      carried(a, b, node)
      expect(sharedRoomOf(b.ctx.db, node)).toEqual(ROOM)
      expect(parentsOf(b, node)).toContain(SHARED_BLOCK_ID)
      expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())
      expect(state(b, node)).not.toEqual(['ended'])
    })
  })

  it.each([
    ['one pass', false],
    ['steps', true],
  ])('with a mark of the stay the index holds and a later stay of the same room, moves the row’s stay and ends nothing, in %s', async (_how, steps) => {
    await withDevices((a, b) => {
      const { node, ferry } = sharedOnBoth(a, b, THEIRS)
      write(a, () => {
        endStay(a.ctx.db, node, THEIRS.room, 1, false)
        holdStay(a.ctx.db, node, { ...THEIRS, stay: 3 })
      })
      take(b, steps)
      carried(a, b, node)
      expect(sharedRoomOf(b.ctx.db, node)).toEqual({ ...THEIRS, stay: 3 })
      expect(state(b, node)).not.toEqual(['ended'])
      expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())
      expect(parentsOf(b, node)).toContain(SHARED_BLOCK_ID)
    })
  })

  it.each([
    ['one pass', false],
    ['steps', true],
  ])('with a mark of the stay the index holds and no later stay, marks someone else’s node ended and moves none of its rows, in %s', async (_how, steps) => {
    await withDevices((a, b) => {
      const { node, ferry } = sharedOnBoth(a, b, THEIRS)
      // The first computer ends the stay: the mark goes in the write that marks the node ended, before the copy is made.
      write(a, () => {
        endStay(a.ctx.db, node, THEIRS.room, 1, false)
        markEnded(a.ctx.db, node)
      })
      take(b, steps)
      carried(a, b, node)
      expect(state(b, node)).toEqual(['ended'])
      // The copy made, the node and its room's row leave the first computer, which changes nothing more here.
      write(a, () => {
        dropSharedNode(a.ctx, node)
      })
      expect(sharedRoomOf(a.ctx.db, node)).toBeNull()
      take(b, steps)
      expect(state(b, node)).toEqual(['ended'])
      expect(sharedRoomOf(b.ctx.db, node)).toEqual(THEIRS)
      expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())
      expect(parentsOf(b, node)).toContain(SHARED_BLOCK_ID)
      expect([node, ferry].map((id) => [recorded(b, id), inTrash(b, id)])).toEqual([
        [false, false],
        [false, false],
      ])
    })
  })

  it.each([
    ['one pass', false],
    ['steps', true],
  ])(
    'with a mark of the stay the index holds and no later stay, takes the person’s own node home, then shares it in its new room, in %s',
    async (_how, steps) => {
      await withDevices((a, b) => {
        const { node, ferry } = sharedOnBoth(a, b, OTHER)
        // A stop, then a share again in a room of its own, before the second computer takes either.
        write(a, () => {
          endStay(a.ctx.db, node, OTHER.room, 0, true)
          moveHomeFromShared(a.ctx, node)
        })
        write(a, () => moveHomeToShared(a.ctx, node, ROOM))
        take(b, steps)
        carried(a, b, node)
        expect(sharedRoomOf(b.ctx.db, node)).toEqual(ROOM)
        expect(parentsOf(b, node)).toContain(SHARED_BLOCK_ID)
        expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())
        expect([node, ferry].map((id) => indexHolds(b, id))).toEqual([true, true])
      })
    },
  )

  it('takes the person’s own node home at a mark of its stay, as a stop on the other computer leaves it', async () => {
    await withDevices((a, b) => {
      const { node, ferry } = sharedOnBoth(a, b, ROOM)
      write(a, () => {
        endStay(a.ctx.db, node, ROOM.room, 0, true)
        moveHomeFromShared(a.ctx, node)
      })
      take(b, false)
      carried(a, b, node)
      expect(sharedRoomOf(b.ctx.db, node)).toBeNull()
      expect(sharedBlocksOf(b, node)).toEqual([])
      expect(parentsOf(b, node)).not.toContain(SHARED_BLOCK_ID)
      expect([node, ferry].map((id) => [indexHolds(b, id), recorded(b, id)])).toEqual([
        [true, true],
        [true, true],
      ])
    })
  })

  it('with no mark of the stay the index holds and a later stay of the same room, moves the row’s stay', async () => {
    await withDevices((a, b) => {
      const { node } = sharedOnBoth(a, b, THEIRS)
      write(a, () => {
        holdStay(a.ctx.db, node, { ...THEIRS, stay: 3 })
      })
      take(b, false)
      carried(a, b, node)
      expect(sharedRoomOf(b.ctx.db, node)).toEqual({ ...THEIRS, stay: 3 })
      expect(state(b, node)).not.toEqual(['ended'])
    })
  })

  it('with the stay the index holds, writes the columns that differ', async () => {
    await withDevices((a, b) => {
      const { node } = sharedOnBoth(a, b, { ...THEIRS, owner: null })
      write(a, () => {
        holdStay(a.ctx.db, node, THEIRS)
      })
      take(b, false)
      carried(a, b, node)
      expect(sharedRoomOf(b.ctx.db, node)).toEqual(THEIRS)
    })
  })

  it('with nothing about the stay the index holds, changes nothing: a stay’s row gone from the document ends nothing', async () => {
    await withDevices((a, b) => {
      const { node, ferry } = sharedOnBoth(a, b, THEIRS)
      write(a, () => {
        a.ctx.db.prepare('DELETE FROM shared_stays WHERE node_id = ?').run(node)
        endStay(a.ctx.db, node, OTHER.room, 4, false)
      })
      take(b, false)
      carried(a, b, node)
      expect(sharedRoomOf(b.ctx.db, node)).toEqual(THEIRS)
      expect(state(b, node)).not.toEqual(['ended'])
      expect(sharedBlocksOf(b, node)).toEqual([node, ferry].sort())
    })
  })
})

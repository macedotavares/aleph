// Two shared nodes, one inside the other, end for a person with two computers (backlog #2398): each computer makes or
// takes the copies in an order of its own, and both come to the same rows, joined as the nodes were. Every name and
// text is invented.

import { describe, expect, it } from 'vitest'
import { HOME_BLOCK_ID, present } from '@aleph/shared'
import { endStay, sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { createBlock } from '../services/block-edits.js'
import { keepCopySteps } from '../services/kept-copy.js'
import { createPlacement, movePlacement } from '../services/placement-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { dropTakenOut } from '../services/taken-out.js'
import { inIndex } from '../services/taken-rows.js'
import { runSteps } from '../services/write-line.js'
import { copyIdOf, takenOutIdOf } from '../sharing/kept-copy-id.js'
import { markEnded } from '../sharing/manifest.js'
import { exchange, same, settled, withDevices, type Device } from '../../../test-support/devices.js'

const roomOf = (byte: string): SharedRoom => ({
  room: byte.repeat(32),
  relay: 'wss://relay.example',
  openedAt: '2026-12-26T10:00:00.000Z',
  owner: 'ef'.repeat(32),
  theirs: true,
  stay: 1,
})
const [NOTES_ROOM, TRIP_ROOM] = [roomOf('ab'), roomOf('cd')]

/** `write` on `d` as the sharing service runs it, and what it wrote in `d`'s log. */
function write(d: Device, run: () => void): void {
  asSharing(d.ctx.db, () => {
    d.ctx.db.transaction(run)()
  })
  settled(d)
}

/** The shared node `node` ends on `d`: the mark, then the copy, whose rows are made unless another computer's arrived. */
function end(d: Device, node: string): void {
  const { db } = d.ctx
  const { room, stay } = present(sharedRoomOf(db, node))
  write(d, () => {
    markEnded(db, node)
    endStay(db, node, room, stay, false)
  })
  const idOf = (id: string): string => copyIdOf(room, stay, id)
  const makes = !inIndex(db, idOf(node))
  write(d, () => {
    runSteps(keepCopySteps(d.ctx, node, idOf, makes))
  })
}

interface Ids {
  trip: string
  notes: string
  ferry: string
}

/** Trip plan, which lists a row that links to Notes and then Notes, both shared, on `l` and on `d`. */
function shared(l: Device, d: Device): Ids {
  const { db } = l.ctx
  const add = (text: string, parent: string): string => createBlock(l.ctx, text, null, parent, positionAfterLast(db, parent)).block.id
  const [trip, notes] = [add('Trip plan', HOME_BLOCK_ID), add('Notes', HOME_BLOCK_ID)]
  const ferry = add(`Book the ferry, see [[id:${notes}][Notes]]`, trip)
  createPlacement(l.ctx, notes, trip, positionAfterLast(db, trip))
  settled(l)
  exchange([l, d])
  write(l, () => {
    moveHomeToShared(l.ctx, notes, NOTES_ROOM)
    moveHomeToShared(l.ctx, trip, TRIP_ROOM)
  })
  exchange([l, d])
  return { trip, notes, ferry }
}

/** What Trip plan's copy lists on `d`, and what its ferry row says; and the same as it should read, joined as the nodes were. */
function copiesOn({ ctx }: Device, { trip, notes, ferry }: Ids): { read: unknown; joined: unknown } {
  const [tripCopy, ferryCopy] = [trip, ferry].map((id) => copyIdOf(TRIP_ROOM.room, TRIP_ROOM.stay, id))
  const notesCopy = copyIdOf(NOTES_ROOM.room, NOTES_ROOM.stay, notes)
  return {
    read: {
      list: ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(tripCopy),
      text: ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ferryCopy),
    },
    joined: { list: [ferryCopy, notesCopy], text: `Book the ferry, see [[id:${notesCopy}][Notes]]` },
  }
}

describe('a row moved out of a shared node on one computer, and another node that links to it ends on the other (#2435)', () => {
  it('is named by the id it has now in the copy, on both', async () => {
    await withDevices((l, d) => {
      const add = (text: string, parent: string): string => createBlock(l.ctx, text, null, parent, positionAfterLast(l.ctx.db, parent)).block.id
      const [trip, notes] = [add('Trip plan', HOME_BLOCK_ID), add('Notes', HOME_BLOCK_ID)]
      const tent = add('Air the tent', notes)
      const ferry = add(`Book the ferry after [[id:${tent}][Air the tent]]`, trip)
      settled(l)
      exchange([l, d])
      write(l, () => {
        moveHomeToShared(l.ctx, notes, NOTES_ROOM)
        moveHomeToShared(l.ctx, trip, TRIP_ROOM)
      })
      exchange([l, d])
      const place = l.ctx.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(tent) as string
      movePlacement(l.ctx, place, HOME_BLOCK_ID, positionAfterLast(l.ctx.db, HOME_BLOCK_ID))
      settled(l)
      // The node's document drops the row on the other computer, as the move's mark tells it.
      exchange([l, d])
      write(d, () => {
        dropTakenOut(d.ctx.db, notes, tent)
      })
      end(d, trip)
      exchange([l, d])
      end(l, trip)
      exchange([l, d])
      same(l, d, 'Trip plan ended')
      const text = `Book the ferry after [[id:${takenOutIdOf(NOTES_ROOM.room, NOTES_ROOM.stay, tent, 0)}][Air the tent]]`
      const copy = copyIdOf(TRIP_ROOM.room, TRIP_ROOM.stay, ferry)
      for (const { ctx } of [l, d]) expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(copy)).toBe(text)
    })
  }, 120_000)
})

describe('two shared nodes, one inside the other, end on two computers (#2398)', () => {
  /** Which of `l` and `d` writes the files. */
  const WRITES: Array<[boolean, boolean]> = [
    [true, true],
    [true, false],
    [false, true],
  ]

  it.each(WRITES)(
    'in opposite orders, apart: files written by the first %s, by the second %s',
    async (...writes) => {
      await withDevices((l, d) => {
        const ids = shared(l, d)
        end(d, ids.notes)
        end(l, ids.trip)
        end(d, ids.trip)
        end(l, ids.notes)
        exchange([l, d])
        same(l, d, 'both nodes ended')
        for (const one of [l, d]) {
          const { read, joined } = copiesOn(one, ids)
          expect(read).toEqual(joined)
        }
      }, writes)
    },
    120_000,
  )

  it.each(WRITES)(
    'each taking the other’s copy between: files written by the first %s, by the second %s',
    async (...writes) => {
      await withDevices((l, d) => {
        const ids = shared(l, d)
        end(d, ids.notes)
        end(l, ids.trip)
        d.doc.take()
        settled(d)
        end(d, ids.trip)
        l.doc.take()
        settled(l)
        end(l, ids.notes)
        exchange([l, d])
        same(l, d, 'both nodes ended')
        for (const one of [l, d]) {
          const { read, joined } = copiesOn(one, ids)
          expect(read).toEqual(joined)
        }
      }, writes)
    },
    120_000,
  )
})

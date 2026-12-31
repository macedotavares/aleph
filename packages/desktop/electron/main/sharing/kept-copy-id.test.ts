// The stay a kept copy belongs to and the ids its blocks take (docs/plans/kept-copy.md, step 1). Ana shares "Trip
// plan" with Bea.

import { describe, expect, it } from 'vitest'
import { makeMemberGrant, makeMemberLeave, makeMemberRemoval, makeRoomOpen } from '@aleph/identity'
import { startsSharedFile } from '@aleph/org'
import { newBlockId, timeOfId, type RoomControl } from '@aleph/shared'
import { ana, bea, beaLaptop, cai, tripPlan } from '../../../../relay/src/test-support/parties.js'
import { choseToLeave, copyIdOf, endsLast, stayOf, upToEnding } from './kept-copy-id.js'
import type { HeardControl } from './node-store.js'

const AT = Date.parse('2026-12-31T10:00:00Z')
const NODE = '019b5a10-0000-7000-8000-00000000d001'
const ROOM = tripPlan.key
const ROW = '019b5a10-0000-7000-8000-00000000d002'
/** An id that holds no time, as Emacs's `org-id` makes one. */
const PLAIN = '3f2b8c1e-9a4d-4e6b-b1c7-52d0a9e8f413'

const open = makeRoomOpen(tripPlan.seed, { owner: ana.key, node: NODE, at: AT })
const grant = (seq: number, role: 'edit' | 'view' = 'edit', person = bea.key) => makeMemberGrant(tripPlan.seed, { person, role, seq, at: AT + seq })
const removal = (seq: number, person = bea.key) => makeMemberRemoval(tripPlan.seed, { person, seq, at: AT + seq })
/** A grant numbered `seq` that changes what Bea may do, naming the grant `changes` it replaces. */
const changing = (seq: number, changes: number, person = bea.key) => makeMemberGrant(tripPlan.seed, { person, role: 'view', seq, at: AT + seq, changes })
const leave = (named: number) => makeMemberLeave({ room: ROOM, grant: named, at: AT + named }, beaLaptop.seed, beaLaptop.proof)

/** The room's log after its open, in the order the relay stored the documents. */
const log = (...controls: RoomControl[]): HeardControl[] => [open, ...controls].map((control, at) => ({ n: at + 1, records: 0, control }))
const stay = (...controls: RoomControl[]) => stayOf(log(...controls), bea.key, () => true)

describe('the stay a copy belongs to', () => {
  it('is the number of the one grant', () => {
    expect(stay(grant(1))).toBe(1)
  })

  it('keeps its number through a change of role', () => {
    expect(stay(grant(1), grant(2, 'view'))).toBe(1)
  })

  it('takes the second grant’s number for a person let in again', () => {
    expect(stay(grant(1), removal(2), grant(3))).toBe(3)
  })

  it('is the stay a removal ended', () => {
    expect(stay(grant(1), removal(2))).toBe(1)
  })

  it('is the stay a leave of its grant ended', () => {
    expect(stay(grant(1), leave(1))).toBe(1)
  })

  it('is the stay a leave ended, after a removal signed without hearing of it', () => {
    expect(stay(grant(1), leave(1), removal(2))).toBe(1)
  })

  it('is the stay two removals ended', () => {
    expect(stay(grant(1), removal(2), removal(3))).toBe(1)
  })

  it('counts an ending stored twice as one', () => {
    for (const ending of [removal(2), leave(1)]) expect(stay(grant(1), ending, ending)).toBe(1)
  })

  it('is the second stay a leave ended', () => {
    expect(stay(grant(1), removal(2), grant(3), leave(3))).toBe(3)
  })

  it('is the same in whatever order the relay stored the documents', () => {
    expect(stay(removal(2), grant(3), grant(1))).toBe(3)
    expect(stay(leave(1), grant(1))).toBe(1)
  })

  it('reads this person’s documents alone', () => {
    expect(stay(grant(1, 'edit', cai.key), grant(2), removal(3, cai.key))).toBe(2)
  })

  it('is null where the log grants them nothing', () => {
    expect(stay()).toBeNull()
    expect(stay(grant(1, 'edit', cai.key))).toBeNull()
  })

  it('counts nothing a rejected document says', () => {
    const forged = removal(2)
    expect(stayOf(log(grant(1), forged, grant(3)), bea.key, (control) => control !== forged)).toBe(1)
    const unsigned = grant(1)
    expect(stayOf(log(unsigned), bea.key, (control) => control !== unsigned)).toBeNull()
  })
})

// A grant that changes a role names the grant it changes (docs/plans/kept-copy.md, step 3, second amendment).
describe('the stay a copy belongs to, with grants that change a role', () => {
  it('stays the first and ended when Bea’s leave of grant 1 crosses a grant 3 that changes grant 1, in any order', () => {
    for (const docs of [
      [grant(1), leave(1), changing(3, 1)],
      [grant(1), changing(3, 1), leave(1)],
      [changing(3, 1), leave(1), grant(1)],
    ]) {
      expect(stay(...docs)).toBe(1)
      expect(endsLast(log(...docs), bea.key, () => true)).toBe(true)
    }
  })

  it('follows a chain: grant 5 changes 3, which changes 1, and a leave of 3 ends the stay of grant 1', () => {
    const docs = [grant(1), changing(3, 1), leave(3), changing(5, 3)]
    expect(stay(...docs)).toBe(1)
    expect(endsLast(log(...docs), bea.key, () => true)).toBe(true)
  })

  it('starts a new stay at a grant that adds Bea again after her leave, and at one that changes no grant of hers', () => {
    expect(stay(grant(1), leave(1), grant(3))).toBe(3)
    expect(endsLast(log(grant(1), leave(1), grant(3)), bea.key, () => true)).toBe(false)
    expect(stay(grant(1, 'edit', cai.key), grant(2), leave(2), changing(3, 1))).toBe(3)
  })

  it('keeps Bea in the stay a grant added after a removal, whatever her late leave of grant 1 says', () => {
    const docs = [grant(1), removal(2), grant(3), leave(1)]
    expect(stay(...docs)).toBe(3)
    expect(endsLast(log(...docs), bea.key, () => true)).toBe(false)
  })
})

// What a computer that marked the node ended reads once the relay lets it follow the room again (`join.ts`, #2390).
describe('the log up to Bea’s last ending', () => {
  const upTo = (...controls: RoomControl[]) => upToEnding(log(...controls), bea.key, () => true)
  const stayUpTo = (...controls: RoomControl[]) => stayOf(upTo(...controls), bea.key, () => true)

  it('leaves out the grant of a later stay, so the stay is the one that ended', () => {
    expect(stayUpTo(grant(1), removal(2), grant(3))).toBe(1)
    expect(stayUpTo(grant(1), leave(1), grant(3))).toBe(1)
    expect(stayUpTo(grant(3), removal(2), grant(1))).toBe(1)
    expect(endsLast(upTo(grant(1), removal(2), grant(3)), bea.key, () => true)).toBe(true)
  })

  it('is the second stay where a second removal ended it, and a third began after', () => {
    expect(stayUpTo(grant(1), removal(2), grant(3), removal(4), grant(5))).toBe(3)
  })

  it('keeps the room’s open, someone else’s grants, and a change of role inside the stay that ended', () => {
    const docs = [grant(1), changing(2, 1), grant(3, 'edit', cai.key), removal(4), grant(5)]
    expect(upTo(...docs).map(({ control }) => control)).toEqual([open, ...docs.slice(0, 4)])
  })

  it('is the whole log where nothing ends a stay of Bea’s, nor a document that fails its check', () => {
    expect(upTo(grant(1), removal(2, cai.key), grant(3, 'edit', cai.key))).toHaveLength(4)
    const forged = removal(2)
    const docs = log(grant(1), forged, grant(3))
    expect(upToEnding(docs, bea.key, (control) => control !== forged)).toEqual(docs)
  })
})

// A found computer ends its node only when this holds (`join.ts`): Bea's last turn in what the relay handed over ends her stay.
describe('whether what the relay handed over ends Bea’s stay', () => {
  const ends = (...controls: RoomControl[]) => endsLast(log(...controls), bea.key, () => true)

  it('does at a removal or a leave of her last grant', () => {
    expect(ends(grant(1), removal(2))).toBe(true)
    expect(ends(grant(1), leave(1))).toBe(true)
    expect(ends(grant(1), removal(2), grant(3), removal(4))).toBe(true)
  })

  it('does not at an old removal followed by the grant that let her back in, in whatever order the relay stored them', () => {
    expect(ends(grant(1), removal(2), grant(3))).toBe(false)
    expect(ends(grant(3), removal(2), grant(1))).toBe(false)
    expect(ends(removal(2), grant(3))).toBe(false)
  })

  it('does not for a log that names no ending of hers, nor for the endings of someone else', () => {
    expect(ends(grant(1))).toBe(false)
    expect(ends()).toBe(false)
    expect(ends(grant(1), removal(2, cai.key))).toBe(false)
  })

  it('does not for an ending that fails its check', () => {
    const forged = removal(2)
    expect(endsLast(log(grant(1), forged), bea.key, (control) => control !== forged)).toBe(false)
  })
})

// A leave Bea chose is told on none of her computers (docs/plans/kept-copy.md, decision 14).
describe('whether the stay that ended holds a leave Bea chose', () => {
  const chose = (...controls: RoomControl[]) => choseToLeave(log(...controls), bea.key, () => true)

  it('does at her leave, also where a change of role or a removal crossed it, in any order', () => {
    expect(chose(grant(1), leave(1))).toBe(true)
    expect(chose(grant(1), leave(1), changing(3, 1))).toBe(true)
    expect(chose(changing(3, 1), leave(1), grant(1))).toBe(true)
    expect(chose(grant(1), leave(1), removal(2))).toBe(true)
    expect(chose(removal(2), grant(1), leave(1))).toBe(true)
  })

  it('does not at a removal, a stay she never ended, or an old leave of a stay she was let into again after', () => {
    expect(chose(grant(1), removal(2))).toBe(false)
    expect(chose(grant(1))).toBe(false)
    expect(chose(grant(1), leave(1), grant(3))).toBe(false)
    expect(chose(grant(1), leave(1), grant(3), removal(4))).toBe(false)
  })

  it('does not for a leave that fails its check', () => {
    const forged = leave(1)
    expect(choseToLeave(log(grant(1), forged, removal(2)), bea.key, (control) => control !== forged)).toBe(false)
  })
})

describe('the id of a copy', () => {
  it('is the same on every call, and pinned', () => {
    expect(copyIdOf(ROOM, 1, ROW)).toBe(copyIdOf(ROOM, 1, ROW))
    // The ids two computers on different versions have to agree on.
    const room = '0'.repeat(64)
    expect(copyIdOf(room, 1, ROW)).toBe('019b5a10-0000-72d7-aa27-df14e10c66bf')
    expect(copyIdOf(room, 1, PLAIN)).toBe('0fe30088-b8ea-44e0-ad12-89992c9224fd')
  })

  it('differs with the room, the stay and the old id', () => {
    for (const id of [ROW, PLAIN]) {
      const one = copyIdOf(ROOM, 1, id)
      expect(one).not.toBe(id)
      expect(copyIdOf(ana.key, 1, id)).not.toBe(one)
      expect(copyIdOf(ROOM, 3, id)).not.toBe(one)
    }
    expect(copyIdOf(ROOM, 1, NODE)).not.toBe(copyIdOf(ROOM, 1, ROW))
  })

  it('keeps the time of a UUIDv7', () => {
    const made = newBlockId(AT)
    expect(timeOfId(copyIdOf(ROOM, 1, made))).toBe(AT)
    expect(timeOfId(copyIdOf(ROOM, 1, made.toUpperCase()))).toBe(AT)
  })

  it('gives an id that holds no time none', () => {
    expect(timeOfId(copyIdOf(ROOM, 1, PLAIN))).toBeNull()
    expect(copyIdOf(ROOM, 1, PLAIN)).toMatch(/^.{8}-.{4}-4.{3}-[89ab].{3}-.{12}$/u)
  })

  it('can start a file in shared/', () => {
    for (let stayAt = 1; stayAt <= 64; stayAt++) {
      for (const id of [ROW, ROW.toUpperCase(), PLAIN, 'written-by-hand']) expect(startsSharedFile(copyIdOf(ROOM, stayAt, id))).toBe(true)
    }
  })
})

// The stay a kept copy belongs to and the ids its blocks take (docs/plans/kept-copy.md, step 1). Ana shares "Trip
// plan" with Bea.

import { describe, expect, it } from 'vitest'
import {
  linkKeysOf,
  linkSecretOf,
  makeLinkJoin,
  makeMemberGrant,
  makeMemberLeave,
  makeMemberRemoval,
  makeNodeAudience,
  makeRoomOpen,
  nodeLinkOf,
} from '@aleph/identity'
import { startsSharedFile } from '@aleph/org'
import { newBlockId, timeOfId, type RoomControl } from '@aleph/shared'
import { ana, bea, beaLaptop, cai, tripPlan } from '../../../../relay/src/test-support/parties.js'
import { choseToLeave, copyIdOf, endedSince, lastStay, stayOf, takenOutIdOf } from './kept-copy-id.js'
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
      expect(lastStay(log(...docs), bea.key, () => true)).toEqual({ stay: 1, ended: true })
    }
  })

  it('follows a chain: grant 5 changes 3, which changes 1, and a leave of 3 ends the stay of grant 1', () => {
    const docs = [grant(1), changing(3, 1), leave(3), changing(5, 3)]
    expect(stay(...docs)).toBe(1)
    expect(lastStay(log(...docs), bea.key, () => true)).toEqual({ stay: 1, ended: true })
  })

  it('starts a new stay at a grant that adds Bea again after her leave, and at one that changes no grant of hers', () => {
    expect(stay(grant(1), leave(1), grant(3))).toBe(3)
    expect(lastStay(log(grant(1), leave(1), grant(3)), bea.key, () => true)).toEqual({ stay: 3, ended: false })
    expect(stay(grant(1, 'edit', cai.key), grant(2), leave(2), changing(3, 1))).toBe(3)
  })

  it('keeps Bea in the stay a grant added after a removal, whatever her late leave of grant 1 says', () => {
    const docs = [grant(1), removal(2), grant(3), leave(1)]
    expect(stay(...docs)).toBe(3)
    expect(lastStay(log(...docs), bea.key, () => true)).toEqual({ stay: 3, ended: false })
  })
})

// A computer the relay refused ends the stay it holds only when this holds (`join.ts`, docs/plans/accepted-stay.md, R5).
describe('whether what the relay handed over ends the stay Bea’s computer holds', () => {
  const ends = (stay: number, ...controls: RoomControl[]) => endedSince(log(...controls), bea.key, stay, () => true)

  it('does at a removal of hers numbered above the stay, or a leave that names its grant or a later one', () => {
    expect(ends(1, grant(1), removal(2))).toBe(true)
    expect(ends(1, grant(1), leave(1))).toBe(true)
    expect(ends(1, grant(1), changing(3, 1), leave(3))).toBe(true)
    expect(ends(3, grant(1), removal(2), grant(3), removal(4))).toBe(true)
  })

  it('does not at an old removal or leave from before the grant that began the stay, whatever is held back after it', () => {
    expect(ends(3, grant(1), removal(2))).toBe(false)
    expect(ends(3, removal(2))).toBe(false)
    expect(ends(3, leave(1))).toBe(false)
    expect(ends(3, grant(3), removal(2), grant(1))).toBe(false)
  })

  it('does not for a log that names no ending of hers, nor for the endings of someone else', () => {
    expect(ends(1, grant(1))).toBe(false)
    expect(ends(1)).toBe(false)
    expect(ends(1, grant(1), removal(2, cai.key))).toBe(false)
  })

  it('does not for an ending that fails its check', () => {
    const forged = removal(2)
    expect(endedSince(log(grant(1), forged), bea.key, 1, (control) => control !== forged)).toBe(false)
  })
})

// What a computer holds its own stay against (`place.ts`): the last stay of hers the log names, and whether it ended.
describe('the last stay of Bea’s the log names', () => {
  const last = (...controls: RoomControl[]) => lastStay(log(...controls), bea.key, () => true)

  it('is her one grant, standing, or ended by a removal or a leave', () => {
    expect(last(grant(1))).toEqual({ stay: 1, ended: false })
    expect(last(grant(1), removal(2))).toEqual({ stay: 1, ended: true })
    expect(last(grant(1), leave(1))).toEqual({ stay: 1, ended: true })
  })

  it('is the grant that let her in again after a removal, in whatever order the relay stored them', () => {
    expect(last(grant(1), removal(2), grant(3))).toEqual({ stay: 3, ended: false })
    expect(last(grant(3), removal(2), grant(1))).toEqual({ stay: 3, ended: false })
    expect(last(grant(1), removal(2), grant(3), removal(4))).toEqual({ stay: 3, ended: true })
  })

  it('is none for a log that grants her nothing, or a grant that fails its check', () => {
    expect(last()).toEqual({ stay: null, ended: false })
    expect(last(grant(1, 'edit', cai.key))).toEqual({ stay: null, ended: false })
    const forged = grant(1)
    expect(lastStay(log(forged), bea.key, (control) => control !== forged)).toEqual({ stay: null, ended: false })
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

// A row that leaves a shared node takes ids of its own (docs/plans/moved-out-row.md, section 6.2).
describe('the id of a row taken out of a shared node', () => {
  it('is the same on every call, and pinned', () => {
    expect(takenOutIdOf(ROOM, 1, ROW, 0)).toBe(takenOutIdOf(ROOM, 1, ROW, 0))
    // The ids two computers on different versions have to agree on.
    const room = '0'.repeat(64)
    expect(takenOutIdOf(room, 1, ROW, 0)).toBe('019b5a10-0000-7c2d-80a6-8bb49f987d1c')
    expect(takenOutIdOf(room, 1, PLAIN, 0)).toBe('05a88ee9-dfc1-4561-bfe7-4c3b0bb7777e')
  })

  it('differs with the room, the stay, the count and the old id', () => {
    for (const id of [ROW, PLAIN]) {
      const one = takenOutIdOf(ROOM, 1, id, 0)
      expect(one).not.toBe(id)
      expect(takenOutIdOf(ana.key, 1, id, 0)).not.toBe(one)
      expect(takenOutIdOf(ROOM, 3, id, 0)).not.toBe(one)
      expect(takenOutIdOf(ROOM, 1, id, 1)).not.toBe(one)
    }
    expect(takenOutIdOf(ROOM, 1, NODE, 0)).not.toBe(takenOutIdOf(ROOM, 1, ROW, 0))
  })

  it('is not the id the kept copy of the same stay gives the row', () => {
    for (const id of [ROW, PLAIN]) expect(takenOutIdOf(ROOM, 1, id, 0)).not.toBe(copyIdOf(ROOM, 1, id))
  })

  it('keeps the time of a UUIDv7, and holds none for an id that had none', () => {
    const made = newBlockId(AT)
    expect(timeOfId(takenOutIdOf(ROOM, 1, made, 0))).toBe(AT)
    expect(timeOfId(takenOutIdOf(ROOM, 1, made.toUpperCase(), 2))).toBe(AT)
    expect(timeOfId(takenOutIdOf(ROOM, 1, PLAIN, 0))).toBeNull()
  })

  it('can start a file in shared/', () => {
    for (let n = 0; n < 64; n++) {
      for (const id of [ROW, ROW.toUpperCase(), PLAIN, 'written-by-hand']) expect(startsSharedFile(takenOutIdOf(ROOM, 1, id, n))).toBe(true)
    }
  })
})

// A join by the node's link (docs/plans/network-2-links.md, 2b) begins a stay as a grant does, numbered as the
// audience it came by is, and an audience that doesn't keep its person ends it.
describe('the stay of someone who joined by the link', () => {
  const opening = (turn: number, seq: number, number: number, keeps: string[] = []) =>
    makeNodeAudience(tripPlan.seed, {
      opens: { audience: 'link-edit', link: nodeLinkOf(tripPlan.seed, number) },
      keeps,
      turn,
      after: turn - 1,
      seq,
      at: AT + seq,
    })
  const closing = (turn: number, seq: number, keeps: string[] = []) =>
    makeNodeAudience(tripPlan.seed, { opens: { audience: 'people' }, keeps, turn, after: turn - 1, seq, at: AT + seq })
  const joining = (turn: number, number = 1) =>
    makeLinkJoin({ room: ROOM, turn, at: AT }, linkKeysOf(linkSecretOf(tripPlan.seed, number), ROOM).seed, beaLaptop.seed, beaLaptop.proof)
  const last = (...controls: RoomControl[]) => lastStay(log(...controls), bea.key, () => true)
  const ends = (stay: number, ...controls: RoomControl[]) => endedSince(log(...controls), bea.key, stay, () => true)

  it('is numbered as the audience the join came by, in whatever order the relay stored them', () => {
    expect(last(opening(1, 4, 1), joining(1))).toEqual({ stay: 4, ended: false })
    expect(last(joining(1), opening(1, 4, 1))).toEqual({ stay: 4, ended: false })
  })

  it('goes on through audiences that keep her, and through a grant that names her', () => {
    expect(last(opening(1, 4, 1), joining(1), opening(2, 6, 2, [bea.key]), closing(3, 7, [bea.key]))).toEqual({ stay: 4, ended: false })
    expect(last(opening(1, 4, 1), joining(1), changing(6, 4), closing(2, 7))).toEqual({ stay: 4, ended: false })
  })

  it('ends at the audience that doesn’t keep her, at a removal, and at a leave of hers', () => {
    const came = [opening(1, 4, 1), joining(1)]
    for (const ending of [closing(2, 6), removal(6), leave(4)]) {
      expect(last(...came, ending)).toEqual({ stay: 4, ended: true })
      expect(ends(4, ...came, ending)).toBe(true)
    }
    expect(choseToLeave(log(...came, leave(4)), bea.key, () => true)).toBe(true)
    expect(choseToLeave(log(...came, closing(2, 6)), bea.key, () => true)).toBe(false)
  })

  it('begins anew when she joins by the link a reset gave, which the reset that dropped her doesn’t end', () => {
    const docs = [opening(1, 4, 1), joining(1), opening(2, 6, 2), joining(2, 2)]
    expect(last(...docs)).toEqual({ stay: 6, ended: false })
    expect(ends(6, ...docs)).toBe(false)
    expect(ends(4, ...docs)).toBe(true)
  })

  it('is no stay by a link that was reset, by another’s join, or by a join that fails its check', () => {
    expect(last(opening(1, 4, 2), joining(1, 1))).toEqual({ stay: null, ended: false })
    expect(lastStay(log(opening(1, 4, 1), joining(1)), cai.key, () => true)).toEqual({ stay: null, ended: false })
    const forged = joining(1)
    expect(lastStay(log(opening(1, 4, 1), forged), bea.key, (control) => control !== forged)).toEqual({ stay: null, ended: false })
  })
})

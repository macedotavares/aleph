import { createHash, createHmac, hkdfSync } from 'node:crypto'
import type { MemberGrant, Roster } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { OWNER_WRAP_INFO, wrapFor } from './box.js'
import { publicKeyOf, signBytes } from './keys.js'
import { makeProfile, signProfile } from './profile.js'
import { newEpochKey } from './sealed-change.js'
import { signingBytes } from './shapes.js'
import {
  checkControl,
  checkJoinAnswer,
  checkJoinRequest,
  checkOwnerWrap,
  checkRelayHello,
  joinAnswerCard,
  makeEpoch,
  makeJoinAnswer,
  makeJoinRequest,
  makeMemberAccept,
  makeMemberGrant,
  makeMemberLeave,
  makeMemberRemoval,
  makeNodeAudience,
  makeOwnerWrap,
  makeRelayHello,
  makeRoomOpen,
  makeWrap,
  openKeyWrap,
  openOwnerWrap,
  type Invitation,
} from './shared-node.js'
import { nextSeq, rosterOf } from './roster.js'
import { roleOf } from './roster-value.js'
import { signAs } from './statements.js'
import { at, keys, proofOf, removalOf, seeds, type PartyName } from './vector-parties.js'

// A shared node's room (D22 to D26, D32): each maker passes its check, each check refuses what
// it names, and the roster follows D24 under grants, removals, leaves and ties, in any order,
// by the numbers the node's key gave its statements and never by their times.

const ROOM = keys.bookshops
const NODE = '019b4f2a-7c00-7000-8000-000000000005'
const node = seeds.bookshops
const NONE = { removals: [] }
const by = (person: PartyName, device: PartyName) => ({ seed: seeds[device], proof: proofOf(person, device) })
const anaDesktop = by('ana', 'ana-desktop')
const beaLaptop = by('bea', 'bea-laptop')
const caiLaptop = by('cai', 'cai-laptop')
const T = (hour: string): number => at(`2026-12-23T${hour}:00Z`)

const open = makeRoomOpen(node, { owner: keys.ana, node: NODE, at: T('10:00') })
/** A grant numbered `seq`. Its time is 10:05 unless a test is about times. */
const grant = (person: PartyName, role: 'edit' | 'view', seq: number, hour = '10:05'): MemberGrant =>
  makeMemberGrant(node, { person: keys[person], role, seq, at: T(hour) })
const removal = (person: PartyName, seq: number, hour = '11:00') => makeMemberRemoval(node, { person: keys[person], seq, at: T(hour) })
/** An accept of the grant numbered `of`, by Bea's laptop unless another device is given. */
const accept = (of: number, device = beaLaptop) => makeMemberAccept({ room: ROOM, grant: of, at: T('10:20') }, device.seed, device.proof)
/** Who the roster says took the node, by their party's name. */
const took = (roster: Roster | null): string[] =>
  (roster?.members ?? []).flatMap((member) => (member.accepted ? [Object.entries(keys).find(([, key]) => key === member.person)?.[0] ?? member.person] : []))
/** Bea's leave, which gives up the grant numbered `of`. */
const leave = (of: number, hour = '12:00') => makeMemberLeave({ room: ROOM, grant: of, at: T(hour) }, beaLaptop.seed, beaLaptop.proof)
const roles = (roster: Roster | null): Record<string, string> | null =>
  roster === null
    ? null
    : Object.fromEntries(roster.members.map((member) => [Object.entries(keys).find(([, key]) => key === member.person)?.[0] ?? member.person, member.role]))

describe('the makers', () => {
  it('each make a document that passes its check, naming its purpose', () => {
    const epochKey = newEpochKey()
    const docs = [
      [open, 'room-open', null],
      [grant('bea', 'edit', 1), 'member-grant', null],
      [removal('bea', 2), 'member-removal', null],
      [makeEpoch(node, { epoch: 1, seq: 3, at: T('11:00') }), 'epoch', null],
      [
        makeNodeAudience(node, { opens: { audience: 'everyone', domain: 'aleph.example' }, turn: 1, after: 0, keeps: [], seq: 4, at: T('11:00') }),
        'node-audience',
        null,
      ],
      [leave(1), 'member-leave', keys.bea],
      [accept(1), 'member-accept', keys.bea],
      [makeWrap({ room: ROOM, to: keys.bea, kind: 'person', epoch: 0, epochKey }, anaDesktop.seed, anaDesktop.proof), 'wrap', keys.ana],
    ] as const
    for (const [doc, purpose, person] of docs) {
      expect(checkControl(doc, ROOM, NONE), purpose).toEqual({
        ok: true,
        purpose,
        person,
        device: person === null ? null : (doc as { signer: { device: string } }).signer.device,
      })
    }
  })

  it('write a key-signed document as a statement of the node’s key, signed over every field but sig', () => {
    const doc = grant('bea', 'view', 4)
    const { sig, ...body } = doc
    expect(body).toEqual({ v: 1, purpose: 'member-grant', seq: 4, subject: keys.bea, role: 'view', issuer: ROOM, issued_at: '2026-12-23T10:05:00Z' })
    expect(sig).toBe(signBytes(node, signingBytes('member-grant', body)))
  })

  it('number the open 0, and refuse to number another statement 0, below it or with a fraction', () => {
    expect(open.seq).toBe(0)
    expect(() => grant('bea', 'edit', 0)).toThrow('makeMemberGrant: a reader would refuse the document (malformed).')
    expect(() => removal('bea', -1)).toThrow('(malformed)')
    expect(() => makeEpoch(node, { epoch: 1, seq: 1.5, at: T('11:00') })).toThrow('(malformed)')
    expect(() => leave(-1)).toThrow('(malformed)')
  })

  it('refuse to make an epoch 0, a node id out of form and a grant for a key out of form', () => {
    expect(() => makeEpoch(node, { epoch: 0, seq: 1, at: T('11:00') })).toThrow('makeEpoch: a reader would refuse the document (malformed).')
    expect(() => makeRoomOpen(node, { owner: keys.ana, node: '../home', at: T('10:00') })).toThrow('(malformed)')
    expect(() => makeMemberGrant(node, { person: 'bea', role: 'edit', seq: 1, at: T('10:00') })).toThrow('(malformed)')
  })

  it('never let a device sign under a purpose the node’s key signs', () => {
    for (const purpose of ['room-open', 'member-grant', 'member-removal', 'epoch']) {
      expect(() => signAs(purpose, { v: 1 }, anaDesktop.seed)).toThrow(`A device never signs under the format's own purpose "${purpose}".`)
    }
  })

  it('write an accept as its device’s word for its own person, naming the grant', () => {
    const doc = accept(3)
    expect(doc.accept).toEqual({ v: 1, room: ROOM, person: keys.bea, grant: 3, accepted_at: '2026-12-23T10:20:00Z' })
    expect(doc.sig).toBe(signAs('member-accept', doc.accept, beaLaptop.seed))
    expect(() => accept(-1)).toThrow('makeMemberAccept: a reader would refuse the document (malformed).')
  })
})

describe('checkControl', () => {
  it('answers wrong-room for another room’s document, and bad-signature for one changed after signing', () => {
    expect(checkControl(makeMemberGrant(seeds.cai, { person: keys.bea, role: 'edit', seq: 1, at: T('10:05') }), ROOM, NONE)).toEqual({
      ok: false,
      reason: 'wrong-room',
    })
    expect(checkControl({ ...grant('bea', 'view', 1), role: 'edit' }, ROOM, NONE)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(checkControl({ ...grant('bea', 'view', 1), seq: 9 }, ROOM, NONE)).toEqual({ ok: false, reason: 'bad-signature' })
  })

  it('answers malformed for a statement of the node’s key with no number, however well it is signed', () => {
    const body = { v: 1, purpose: 'member-grant', issuer: ROOM, subject: keys.bea, role: 'edit', issued_at: '2026-12-23T10:05:00Z' }
    const signed = (fields: object) => ({ ...fields, sig: signBytes(node, signingBytes('member-grant', fields)) })
    expect(checkControl(signed(body), ROOM, NONE)).toEqual({ ok: false, reason: 'malformed' })
    expect(checkControl(signed({ ...body, seq: 0 }), ROOM, NONE)).toEqual({ ok: false, reason: 'malformed' })
    expect(checkControl(signed({ ...body, seq: '1' }), ROOM, NONE)).toEqual({ ok: false, reason: 'malformed' })
    expect(checkControl(signed({ ...body, seq: 1 }), ROOM, NONE)).toMatchObject({ ok: true })
  })

  it('answers bad-signature for a grant in the room’s name that a device signed', () => {
    const body = { v: 1, purpose: 'member-grant', issuer: ROOM, seq: 1, subject: keys.bea, role: 'edit', issued_at: '2026-12-23T10:05:00Z' }
    expect(checkControl({ ...body, sig: signBytes(anaDesktop.seed, signingBytes('member-grant', body)) }, ROOM, NONE)).toEqual({
      ok: false,
      reason: 'bad-signature',
    })
  })

  it('answers wrong-person for a device that leaves for someone else, and removed for a removed device', () => {
    const body = { v: 1, room: ROOM, person: keys.ana, grant: 0, left_at: '2026-12-23T12:00:00Z' }
    expect(checkControl({ leave: body, sig: signAs('member-leave', body, beaLaptop.seed), signer: beaLaptop.proof }, ROOM, NONE)).toEqual({
      ok: false,
      reason: 'wrong-person',
    })
    expect(checkControl(leave(1), ROOM, { removals: [removalOf('bea', 'bea-laptop')] })).toEqual({ ok: false, reason: 'removed' })
  })

  it('answers wrong-person for a device that accepts for someone else, removed for a removed device, and bad-signature for an accept changed after signing', () => {
    const body = { v: 1, room: ROOM, person: keys.cai, grant: 2, accepted_at: '2026-12-23T10:20:00Z' }
    expect(checkControl({ accept: body, sig: signAs('member-accept', body, beaLaptop.seed), signer: beaLaptop.proof }, ROOM, NONE)).toEqual({
      ok: false,
      reason: 'wrong-person',
    })
    expect(checkControl(accept(1), ROOM, { removals: [removalOf('bea', 'bea-laptop')] })).toEqual({ ok: false, reason: 'removed' })
    const signed = accept(1)
    expect(checkControl({ ...signed, accept: { ...signed.accept, grant: 2 } }, ROOM, NONE)).toEqual({ ok: false, reason: 'bad-signature' })
    // A leave's signature is no accept's: the purpose is part of what a device signs.
    const left = leave(1)
    const asAccept = { accept: { v: 1, room: ROOM, person: keys.bea, grant: 1, accepted_at: left.leave.left_at }, sig: left.sig, signer: left.signer }
    expect(checkControl(asAccept, ROOM, NONE)).toEqual({ ok: false, reason: 'bad-signature' })
  })

  it.each([null, 'grant', [], {}, { purpose: 'member-grant' }, { purpose: 'publish-grant', issuer: ROOM }])(
    'answers malformed for %j, and never throws',
    (value) => {
      expect(checkControl(value, ROOM, NONE)).toEqual({ ok: false, reason: 'malformed' })
    },
  )
})

describe('rosterOf', () => {
  it('makes the owner a member who can edit from the open, at number 0', () => {
    expect(rosterOf(ROOM, [open], NONE)).toEqual({
      room: ROOM,
      node: NODE,
      owner: keys.ana,
      epoch: 0,
      seq: 0,
      members: [{ person: keys.ana, role: 'edit', seq: 0, since: '2026-12-23T10:00:00Z', accepted: true }],
    })
  })

  it('adds each person a grant names, with the grant’s role, number and time, the owner first and then by number', () => {
    const roster = rosterOf(ROOM, [open, grant('cai', 'view', 1, '10:06'), grant('bea', 'edit', 2, '10:05')], NONE)
    expect(roster?.members.map((member) => [member.person, member.role, member.seq, member.since])).toEqual([
      [keys.ana, 'edit', 0, '2026-12-23T10:00:00Z'],
      [keys.cai, 'view', 1, '2026-12-23T10:06:00Z'],
      [keys.bea, 'edit', 2, '2026-12-23T10:05:00Z'],
    ])
    expect(roster?.seq).toBe(2)
    expect(roster === null ? null : [roleOf(roster, keys.bea), roleOf(roster, keys.cai), roleOf(roster, keys['ana-desktop'])]).toEqual(['edit', 'view', null])
  })

  it('takes a member off at a removal with a higher number, and back on at a grant above it', () => {
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', 1), removal('bea', 2)], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', 1), removal('bea', 2), grant('bea', 'view', 3)], NONE))).toEqual({
      ana: 'edit',
      bea: 'view',
    })
  })

  it('lets the higher number hold, in whichever order the documents arrive', () => {
    const docs = [grant('bea', 'edit', 1), removal('bea', 4), grant('bea', 'view', 5), grant('cai', 'edit', 2), removal('cai', 3)]
    const orders = [docs, [...docs].reverse(), [docs[2], docs[0], docs[4], docs[1], docs[3]]]
    for (const order of orders) {
      const roster = rosterOf(ROOM, [open, ...order], NONE)
      expect(roles(roster)).toEqual({ ana: 'edit', bea: 'view' })
      expect(roster?.seq).toBe(5)
    }
  })

  it('orders two role changes of one second by their numbers', () => {
    const editThenView = [grant('bea', 'edit', 1, '10:05'), grant('bea', 'view', 2, '10:05')]
    const viewThenEdit = [grant('bea', 'view', 1, '10:05'), grant('bea', 'edit', 2, '10:05')]
    expect(roles(rosterOf(ROOM, [open, ...editThenView], NONE))).toEqual({ ana: 'edit', bea: 'view' })
    expect(roles(rosterOf(ROOM, [open, editThenView[1], editThenView[0]], NONE))).toEqual({ ana: 'edit', bea: 'view' })
    expect(roles(rosterOf(ROOM, [open, ...viewThenEdit], NONE))).toEqual({ ana: 'edit', bea: 'edit' })
    expect(roles(rosterOf(ROOM, [open, viewThenEdit[1], viewThenEdit[0]], NONE))).toEqual({ ana: 'edit', bea: 'edit' })
  })

  it('never compares a time: a clock that ran ahead on one computer outranks nothing', () => {
    const ahead = removal('bea', 1, '23:59')
    const after = grant('bea', 'edit', 2, '09:00')
    expect(roles(rosterOf(ROOM, [open, ahead, after], NONE))).toEqual({ ana: 'edit', bea: 'edit' })
    expect(roles(rosterOf(ROOM, [open, after, ahead], NONE))).toEqual({ ana: 'edit', bea: 'edit' })
  })

  it('takes a member off at their own leave, and the leave counts for nothing once its device is removed', () => {
    const controls = [open, grant('bea', 'edit', 1), leave(1)]
    expect(roles(rosterOf(ROOM, controls, NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, controls, { removals: [removalOf('bea', 'bea-laptop')] }))).toEqual({ ana: 'edit', bea: 'edit' })
  })

  it('lets a leave give up the grant it names and no later one', () => {
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', 1), leave(1), grant('bea', 'view', 2)], NONE))).toEqual({ ana: 'edit', bea: 'view' })
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', 1), grant('bea', 'view', 2), leave(1)], NONE))).toEqual({ ana: 'edit', bea: 'view' })
    expect(roles(rosterOf(ROOM, [open, leave(2), grant('bea', 'view', 2), grant('bea', 'edit', 1)], NONE))).toEqual({ ana: 'edit' })
  })

  // A grant that changes a role names the grant it changes (docs/plans/kept-copy.md, step 3, second amendment): a leave
  // gives up the membership it was signed in, so a role change the owner signed before hearing of it does not keep the
  // person in, and a grant that adds them again after a leave or a removal is a new membership a late leave never ends.
  describe('a leave and the grants that change a role', () => {
    const changing = (person: PartyName, role: 'edit' | 'view', seq: number, changes: number): MemberGrant =>
      makeMemberGrant(node, { person: keys[person], role, seq, at: T('10:30'), changes })
    /** Bea's and Cai's roles after `docs`, read in their order and in the reverse one. */
    const every = (docs: readonly unknown[]) => {
      const orders = [docs, [...docs].reverse()]
      return orders.map((order) => roles(rosterOf(ROOM, [open, ...order], NONE)))
    }

    it('takes Bea out when her leave of grant 1 crosses a grant 3 that changes grant 1, in either order', () => {
      expect(every([grant('bea', 'edit', 1), changing('bea', 'view', 3, 1), leave(1)])).toEqual([{ ana: 'edit' }, { ana: 'edit' }])
      expect(every([grant('bea', 'edit', 1), leave(1), changing('bea', 'view', 3, 1)])).toEqual([{ ana: 'edit' }, { ana: 'edit' }])
    })

    it('keeps Bea in by a grant that adds her again after her leave', () => {
      expect(every([grant('bea', 'edit', 1), leave(1), grant('bea', 'view', 3)])).toEqual([
        { ana: 'edit', bea: 'view' },
        { ana: 'edit', bea: 'view' },
      ])
    })

    it('keeps Bea in by a grant that adds her again after a removal, whatever her late leave of grant 1 says', () => {
      expect(every([grant('bea', 'edit', 1), removal('bea', 2), grant('bea', 'view', 3), leave(1)])).toEqual([
        { ana: 'edit', bea: 'view' },
        { ana: 'edit', bea: 'view' },
      ])
    })

    it('follows a chain of role changes: grant 5 changes 3, which changes 1, and a leave of 3 takes Bea out', () => {
      expect(every([grant('bea', 'edit', 1), changing('bea', 'view', 3, 1), changing('bea', 'edit', 5, 3), leave(3)])).toEqual([
        { ana: 'edit' },
        { ana: 'edit' },
      ])
    })

    it('counts a grant whose `changes` names another person’s grant as one that adds Bea', () => {
      expect(every([grant('cai', 'view', 1), grant('bea', 'edit', 2), changing('bea', 'view', 3, 1), leave(2)])).toEqual([
        { ana: 'edit', cai: 'view', bea: 'view' },
        { ana: 'edit', cai: 'view', bea: 'view' },
      ])
    })

    it('makes a grant that names the grant it changes, and refuses one that names its own number or a later one', () => {
      expect(changing('bea', 'view', 3, 1).changes).toBe(1)
      expect(grant('bea', 'view', 3).changes).toBeUndefined()
      expect(() => changing('bea', 'view', 3, 3)).toThrow(/would refuse/u)
      expect(() => changing('bea', 'view', 3, 4)).toThrow(/would refuse/u)
    })
  })

  it('gives one number to the removal over a grant, to a leave over a grant, and to view over edit', () => {
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', 3), removal('bea', 3)], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, removal('bea', 3), grant('bea', 'edit', 3)], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, leave(3), grant('bea', 'edit', 3)], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', 3), grant('bea', 'view', 3)], NONE))).toEqual({ ana: 'edit', bea: 'view' })
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'view', 3), grant('bea', 'edit', 3)], NONE))).toEqual({ ana: 'edit', bea: 'view' })
  })

  it('keeps two statements of one number about different people, and counts a gap for nothing', () => {
    const roster = rosterOf(ROOM, [open, grant('bea', 'edit', 4), grant('cai', 'view', 4), makeEpoch(node, { epoch: 1, seq: 4, at: T('11:00') })], NONE)
    expect(roles(roster)).toEqual({ ana: 'edit', bea: 'edit', cai: 'view' })
    expect([roster?.seq, roster?.epoch]).toEqual([4, 1])
  })

  it('reads the highest epoch an epoch document started', () => {
    const controls = [open, makeEpoch(node, { epoch: 2, seq: 2, at: T('12:00') }), makeEpoch(node, { epoch: 1, seq: 1, at: T('11:00') })]
    expect(rosterOf(ROOM, controls, NONE)?.epoch).toBe(2)
  })

  it('lets a forged document, another room’s and a second open change nothing, its number included', () => {
    const forged = { ...grant('cai', 'view', 7), role: 'edit' }
    const otherOpen = makeRoomOpen(node, { owner: keys.cai, node: NODE, at: T('09:00') })
    const otherRoom = makeMemberGrant(seeds.cai, { person: keys.bea, role: 'edit', seq: 8, at: T('10:05') })
    const roster = rosterOf(ROOM, [open, forged, otherOpen, otherRoom], NONE)
    expect(roles(roster)).toEqual({ ana: 'edit' })
    expect(roster?.seq).toBe(0)
  })

  it('answers null when the first document is no open of the room', () => {
    expect(rosterOf(ROOM, [], NONE)).toBeNull()
    expect(rosterOf(ROOM, [grant('bea', 'edit', 1), open], NONE)).toBeNull()
    expect(rosterOf(keys.cai, [open], NONE)).toBeNull()
  })
})

describe('rosterOf, on who took the node', () => {
  it('counts the owner as accepted, and a member only once an accept of theirs names their grant', () => {
    expect(took(rosterOf(ROOM, [open, grant('bea', 'edit', 1), grant('cai', 'view', 2)], NONE))).toEqual(['ana'])
    expect(took(rosterOf(ROOM, [open, grant('bea', 'edit', 1), grant('cai', 'view', 2), accept(1)], NONE))).toEqual(['ana', 'bea'])
    expect(took(rosterOf(ROOM, [open, accept(1), grant('cai', 'view', 2), grant('bea', 'edit', 1)], NONE))).toEqual(['ana', 'bea'])
  })

  it('counts no accept that names a number that is no grant of theirs', () => {
    expect(took(rosterOf(ROOM, [open, grant('bea', 'edit', 1), grant('cai', 'view', 2), accept(2)], NONE))).toEqual(['ana'])
    expect(took(rosterOf(ROOM, [open, grant('bea', 'edit', 1), accept(7)], NONE))).toEqual(['ana'])
    expect(took(rosterOf(ROOM, [open, grant('bea', 'edit', 1), accept(0)], NONE))).toEqual(['ana'])
  })

  it('keeps an accept through a change of role, which asks for no new one', () => {
    const roster = rosterOf(ROOM, [open, grant('bea', 'edit', 1), accept(1), grant('bea', 'view', 2), grant('bea', 'edit', 3)], NONE)
    expect([roles(roster), took(roster)]).toEqual([{ ana: 'edit', bea: 'edit' }, ['ana', 'bea']])
  })

  it('asks someone removed, or who left, and named again for a new accept', () => {
    const removedAndBack = [open, grant('bea', 'edit', 1), accept(1), removal('bea', 2), grant('bea', 'edit', 3)]
    expect(took(rosterOf(ROOM, removedAndBack, NONE))).toEqual(['ana'])
    expect(took(rosterOf(ROOM, [...removedAndBack, accept(3)], NONE))).toEqual(['ana', 'bea'])
    const leftAndBack = [open, grant('bea', 'edit', 1), accept(1), leave(1), grant('bea', 'edit', 2)]
    expect(took(rosterOf(ROOM, leftAndBack, NONE))).toEqual(['ana'])
    expect(took(rosterOf(ROOM, [...leftAndBack, accept(2)], NONE))).toEqual(['ana', 'bea'])
    // The same documents in another order give the same answer.
    expect(took(rosterOf(ROOM, [open, accept(3), grant('bea', 'edit', 3), removal('bea', 2), accept(1), grant('bea', 'edit', 1)], NONE))).toEqual([
      'ana',
      'bea',
    ])
  })

  it('counts no accept by a device that was removed, by another person’s device, or signed for someone else', () => {
    const controls = [open, grant('bea', 'edit', 1), accept(1)]
    expect(took(rosterOf(ROOM, controls, { removals: [removalOf('bea', 'bea-laptop')] }))).toEqual(['ana'])
    expect(took(rosterOf(ROOM, [open, grant('bea', 'edit', 1), accept(1, caiLaptop)], NONE))).toEqual(['ana'])
    const body = { v: 1, room: ROOM, person: keys.bea, grant: 1, accepted_at: '2026-12-23T10:20:00Z' }
    const forged = { accept: body, sig: signAs('member-accept', body, caiLaptop.seed), signer: caiLaptop.proof }
    expect(took(rosterOf(ROOM, [open, grant('bea', 'edit', 1), forged], NONE))).toEqual(['ana'])
  })

  it('lets an accept change neither who is a member nor the roster’s number', () => {
    const roster = rosterOf(ROOM, [open, accept(1)], NONE)
    expect([roles(roster), roster?.seq]).toEqual([{ ana: 'edit' }, 0])
  })
})

describe('nextSeq', () => {
  it('is 1 for a room whose open is all there is, and one above the roster’s number after that', () => {
    expect(nextSeq(null, [])).toBe(1)
    expect(nextSeq(rosterOf(ROOM, [open], NONE), [])).toBe(1)
    expect(nextSeq(rosterOf(ROOM, [open, grant('bea', 'edit', 1), removal('bea', 6)], NONE), [])).toBe(7)
  })

  it('counts the statements this computer signed that still wait to be sent, and no device-signed document', () => {
    const roster = rosterOf(ROOM, [open, grant('bea', 'edit', 1)], NONE)
    expect(nextSeq(roster, [open, grant('cai', 'view', 2), leave(9)])).toBe(3)
    expect(nextSeq(null, [open, grant('bea', 'edit', 1), removal('bea', 2)])).toBe(3)
  })
})

describe('makeWrap and openKeyWrap', () => {
  const epochKey = newEpochKey()
  it('open with the person’s key for a person’s wrap and the device’s key for a device’s, and with no other', () => {
    const forBea = makeWrap({ room: ROOM, to: keys.bea, kind: 'person', epoch: 0, epochKey }, anaDesktop.seed, anaDesktop.proof)
    const forLaptop = makeWrap({ room: ROOM, to: keys['bea-laptop'], kind: 'device', epoch: 0, epochKey }, anaDesktop.seed, anaDesktop.proof)
    expect(openKeyWrap(forBea, seeds.bea)).toEqual(epochKey)
    expect(openKeyWrap(forLaptop, seeds['bea-laptop'])).toEqual(epochKey)
    expect(openKeyWrap(forBea, seeds['bea-laptop'])).toBeNull()
    expect(openKeyWrap(forBea, seeds.cai)).toBeNull()
  })

  it.each([null, {}, { wrap: { box: 7 } }])('answers null for %j', (value) => {
    expect(openKeyWrap(value, seeds.bea)).toBeNull()
  })
})

describe('makeJoinRequest and checkJoinRequest', () => {
  const secret = createHash('sha256').update('an invented invitation', 'utf8').digest('hex')
  const link: Invitation = { node: ROOM, invite: '0123456789abcdef0123456789abcdef', secret }
  const card = signProfile(makeProfile({ author: keys.bea, name: 'Bea Sousa', issuedAt: T('10:00') }), beaLaptop.seed, beaLaptop.proof)
  const request = makeJoinRequest({ link, card, at: T('10:05') }, beaLaptop.seed, beaLaptop.proof)

  it('passes, naming the person, the device and the opened card', () => {
    expect(checkJoinRequest(request, link, NONE)).toEqual({ ok: true, person: keys.bea, device: keys['bea-laptop'], card })
  })

  it('carries no name the relay could read', () => {
    expect(JSON.stringify(request)).not.toContain('Bea Sousa')
  })

  it('makes its proof as the format says: HMAC-SHA256 under a key the secret gives, over the body without proof', () => {
    const proofKey = hkdfSync('sha256', Buffer.from(secret, 'hex'), Buffer.from(ROOM, 'hex'), 'aleph-join-proof-v1', 32)
    const { proof, ...unproved } = request.request
    expect(proof).toBe(createHmac('sha256', Buffer.from(proofKey)).update(signingBytes('join-request-proof', unproved)).digest('hex'))
  })

  it('answers wrong-room, wrong-invite and bad-proof for another room, invitation or secret', () => {
    expect(checkJoinRequest(request, { ...link, node: keys.cai }, NONE)).toEqual({ ok: false, reason: 'wrong-room' })
    expect(checkJoinRequest(request, { ...link, invite: 'f'.repeat(32) }, NONE)).toEqual({ ok: false, reason: 'wrong-invite' })
    expect(checkJoinRequest(request, { ...link, secret: '0'.repeat(64) }, NONE)).toEqual({ ok: false, reason: 'bad-proof' })
    expect(checkJoinRequest(request, { ...link, secret: 'not hex' }, NONE)).toEqual({ ok: false, reason: 'bad-proof' })
  })

  it('answers bad-signature for a body changed after signing, and removed for a removed device', () => {
    expect(checkJoinRequest({ ...request, request: { ...request.request, requested_at: '2026-12-23T10:05:01Z' } }, link, NONE)).toEqual({
      ok: false,
      reason: 'bad-signature',
    })
    expect(checkJoinRequest(request, link, { removals: [removalOf('bea', 'bea-laptop')] })).toEqual({ ok: false, reason: 'removed' })
  })

  it('answers wrong-person for a device that asks for someone else', () => {
    const body = { ...request.request, person: keys.cai }
    expect(checkJoinRequest({ ...request, request: body, sig: signAs('join-request', body, beaLaptop.seed) }, link, NONE)).toEqual({
      ok: false,
      reason: 'wrong-person',
    })
  })

  it('refuses to make a request with another person’s card, or with an invitation out of form', () => {
    const caiCard = signProfile(makeProfile({ author: keys.cai, name: 'Cai Rocha', issuedAt: T('10:00') }), caiLaptop.seed, caiLaptop.proof)
    expect(() => makeJoinRequest({ link, card: caiCard, at: T('10:05') }, beaLaptop.seed, beaLaptop.proof)).toThrow(
      'makeJoinRequest: the card is not the person’s who asks.',
    )
    expect(() => makeJoinRequest({ link: { ...link, secret: 'short' }, card, at: T('10:05') }, beaLaptop.seed, beaLaptop.proof)).toThrow(
      'makeJoinRequest: an invitation is',
    )
  })

  it.each([null, 'knock', {}, { request: {} }])('answers malformed for %j, and never throws', (value) => {
    expect(checkJoinRequest(value, link, NONE)).toEqual({ ok: false, reason: 'malformed' })
  })
})

describe('makeJoinAnswer, checkJoinAnswer and joinAnswerCard', () => {
  const card = signProfile(makeProfile({ author: keys.ana, name: 'Ana Lima', issuedAt: T('09:00') }), anaDesktop.seed, anaDesktop.proof)
  const toCai = { person: keys.cai, device: keys['cai-laptop'], invite: '0f1e2d3c4b5a69788796a5b4c3d2e1f0', at: T('11:00') }
  const used = makeJoinAnswer(node, { ...toCai, answer: 'used', card })

  it('passes under the room, naming the person, the invitation and the reason', () => {
    expect(checkJoinAnswer(used, ROOM)).toEqual({ ok: true, person: keys.cai, invite: toCai.invite, answer: 'used' })
    expect(used).toMatchObject({ purpose: 'join-answer', issuer: ROOM, subject: keys.cai })
  })

  it('carries the owner’s card for the device that asked alone, and no name the relay could read', () => {
    expect(JSON.stringify(used)).not.toContain('Ana Lima')
    expect(joinAnswerCard(used, caiLaptop.seed)?.profile.name).toBe('Ana Lima')
    expect(joinAnswerCard(used, beaLaptop.seed)).toBeNull()
    expect(joinAnswerCard(makeJoinAnswer(node, { ...toCai, answer: 'ended', card: null }), caiLaptop.seed)).toBeNull()
  })

  it('answers wrong-room for another room, and bad-signature for an answer changed after signing or signed by a device', () => {
    expect(checkJoinAnswer(used, keys.cai)).toEqual({ ok: false, reason: 'wrong-room' })
    expect(checkJoinAnswer({ ...used, answer: 'ended' }, ROOM)).toEqual({ ok: false, reason: 'bad-signature' })
    const { sig: _sig, ...body } = used
    expect(checkJoinAnswer({ ...body, sig: signBytes(anaDesktop.seed, signingBytes('join-answer', body)) }, ROOM)).toEqual({
      ok: false,
      reason: 'bad-signature',
    })
    expect(() => signAs('join-answer', body, anaDesktop.seed)).toThrow('A device never signs under the format\'s own purpose "join-answer".')
  })

  it('is never taken as a control document', () => {
    expect(checkControl(used, ROOM, NONE)).toEqual({ ok: false, reason: 'malformed' })
  })
})

describe('makeRelayHello and checkRelayHello', () => {
  const challenge = 'c'.repeat(64)
  const relay = 'ws://localhost:8787'
  const hello = makeRelayHello({ challenge, relay }, beaLaptop.seed, beaLaptop.proof)

  it('passes for the challenge and relay it signed, naming the person and the device', () => {
    expect(checkRelayHello(hello, { challenge, relay }, NONE)).toEqual({ ok: true, person: keys.bea, device: keys['bea-laptop'] })
  })

  it('answers bad-hello for another challenge or relay, and removed for a removed device', () => {
    expect(checkRelayHello(hello, { challenge: 'd'.repeat(64), relay }, NONE)).toEqual({ ok: false, reason: 'bad-hello' })
    expect(checkRelayHello(hello, { challenge, relay: 'ws://localhost:9999' }, NONE)).toEqual({ ok: false, reason: 'bad-hello' })
    expect(checkRelayHello(hello, { challenge, relay }, { removals: [removalOf('bea', 'bea-laptop')] })).toEqual({ ok: false, reason: 'removed' })
  })

  it('refuses to make a hello for a relay the app wouldn’t connect to', () => {
    expect(() => makeRelayHello({ challenge, relay: 'ws://relay.example' }, beaLaptop.seed, beaLaptop.proof)).toThrow('(malformed)')
  })
})

describe('makeOwnerWrap, checkOwnerWrap and openOwnerWrap (D23)', () => {
  const anaLaptop = by('ana', 'ana-laptop')
  const forAna = makeOwnerWrap(node, { to: keys.ana, kind: 'person', at: T('10:01') })
  const forLaptop = makeOwnerWrap(node, { to: keys['ana-laptop'], kind: 'device', at: T('10:02') })
  const hexOf = (bytes: Uint8Array | null): string | null => (bytes === null ? null : Buffer.from(bytes).toString('hex'))
  const NODE_SEED = hexOf(node)

  it('passes under the room, naming the key it is for and its kind', () => {
    expect(checkOwnerWrap(forAna, ROOM)).toEqual({ ok: true, to: keys.ana, kind: 'person' })
    expect(checkOwnerWrap(forLaptop, ROOM)).toEqual({ ok: true, to: keys['ana-laptop'], kind: 'device' })
    expect(forAna).toMatchObject({ v: 1, purpose: 'owner-wrap', issuer: ROOM, subject: keys.ana, kind: 'person' })
    expect(Buffer.from(forAna.box, 'base64')).toHaveLength(92)
  })

  it('gives the node’s key back to the owner’s person key, as a recovery sheet brings it, and to the computer it names', () => {
    expect(hexOf(openOwnerWrap(forAna, seeds.ana, ROOM))).toBe(NODE_SEED)
    expect(hexOf(openOwnerWrap(forLaptop, anaLaptop.seed, ROOM))).toBe(NODE_SEED)
    const opened = openOwnerWrap(forAna, seeds.ana, ROOM)
    expect(opened === null ? null : publicKeyOf(opened)).toBe(ROOM)
  })

  it('opens for no member, no member’s computer, no other computer of the owner, and not for the node’s public key', () => {
    for (const seed of [seeds.bea, beaLaptop.seed, seeds.cai, caiLaptop.seed, anaDesktop.seed, anaLaptop.seed])
      expect(openOwnerWrap(forAna, seed, ROOM)).toBeNull()
    for (const seed of [seeds.ana, seeds.bea, beaLaptop.seed, anaDesktop.seed]) expect(openOwnerWrap(forLaptop, seed, ROOM)).toBeNull()
  })

  it('holds nothing a reader without the key can use: no seed, and a new box at every making', () => {
    const text = JSON.stringify([forAna, forLaptop])
    expect(text).not.toContain(String(NODE_SEED))
    expect(text).not.toContain(Buffer.from(node).toString('base64').slice(0, 20))
    expect(makeOwnerWrap(node, { to: keys.ana, kind: 'person', at: T('10:01') }).box).not.toBe(forAna.box)
  })

  it('never opens as a content key’s wrap, nor a content key’s wrap as it', () => {
    const asContent = makeWrap({ room: ROOM, to: keys.ana, kind: 'person', epoch: 0, epochKey: newEpochKey() }, anaDesktop.seed, anaDesktop.proof)
    // The owner's box in a content wrap's place opens to nothing, so no member's device takes the node's key for a content key.
    expect(openKeyWrap({ ...asContent, wrap: { ...asContent.wrap, box: forAna.box } }, seeds.ana)).toBeNull()
    // A content wrap's box in an owner wrap's place opens to nothing either.
    const { sig: _sig, ...body } = { ...forAna, box: Buffer.from(wrapFor(keys.ana, node)).toString('base64') }
    const signed = { ...body, sig: signBytes(node, signingBytes('owner-wrap', body)) }
    expect(checkOwnerWrap(signed, ROOM)).toEqual({ ok: true, to: keys.ana, kind: 'person' })
    expect(openOwnerWrap(signed, seeds.ana, ROOM)).toBeNull()
  })

  it('answers null for a box that holds another key than the room’s, whoever signed it', () => {
    const other = { ...forAna, box: Buffer.from(wrapFor(keys.ana, seeds.cai, OWNER_WRAP_INFO)).toString('base64') }
    expect(openOwnerWrap(other, seeds.ana, ROOM)).toBeNull()
    expect(openOwnerWrap(forAna, seeds.ana, keys.cai)).toBeNull()
  })

  it('answers wrong-room for another room, and bad-signature for a wrap changed after signing or signed by a device', () => {
    expect(checkOwnerWrap(forAna, keys.cai)).toEqual({ ok: false, reason: 'wrong-room' })
    expect(checkOwnerWrap({ ...forAna, subject: keys.bea }, ROOM)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(checkOwnerWrap({ ...forAna, box: forLaptop.box }, ROOM)).toEqual({ ok: false, reason: 'bad-signature' })
    const { sig: _sig, ...body } = forAna
    expect(checkOwnerWrap({ ...body, sig: signBytes(anaDesktop.seed, signingBytes('owner-wrap', body)) }, ROOM)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(checkOwnerWrap({ ...body, sig: signBytes(seeds.ana, signingBytes('owner-wrap', body)) }, ROOM)).toEqual({ ok: false, reason: 'bad-signature' })
    expect(() => signAs('owner-wrap', body, anaDesktop.seed)).toThrow('A device never signs under the format\'s own purpose "owner-wrap".')
  })

  it('is never taken as a control document, and changes no roster', () => {
    expect(checkControl(forAna, ROOM, NONE)).toEqual({ ok: false, reason: 'malformed' })
    expect(rosterOf(ROOM, [open, forAna, forLaptop], NONE)).toEqual(rosterOf(ROOM, [open], NONE))
  })

  it.each([null, 'wrap', {}, { ...forAna, kind: 'member' }, { ...forAna, box: 'AAECAw==' }, { ...forAna, subject: 'ana' }])(
    'answers malformed for %j, and never throws',
    (value) => {
      expect(checkOwnerWrap(value, ROOM)).toEqual({ ok: false, reason: 'malformed' })
    },
  )

  it.each([null, 'wrap', {}, { box: 7 }, { box: 'AAECAw==' }, { box: '' }])('opens nothing from %j, and never throws', (value) => {
    expect(openOwnerWrap(value, seeds.ana, ROOM)).toBeNull()
  })
})

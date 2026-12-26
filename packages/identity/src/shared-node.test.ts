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
  makeMemberGrant,
  makeMemberLeave,
  makeMemberRemoval,
  makeOwnerWrap,
  makeRelayHello,
  makeRoomOpen,
  makeWrap,
  openKeyWrap,
  openOwnerWrap,
  roleOf,
  rosterOf,
  type Invitation,
} from './shared-node.js'
import { signAs } from './statements.js'
import { at, keys, proofOf, removalOf, seeds, type PartyName } from './vector-parties.js'

// A shared node's room (D22 to D26, D32): each maker passes its check, each check refuses what
// it names, and the roster follows D24 under grants, removals, leaves and ties, in any order.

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
const grant = (person: PartyName, role: 'edit' | 'view', hour: string): MemberGrant => makeMemberGrant(node, { person: keys[person], role, at: T(hour) })
const removal = (person: PartyName, hour: string) => makeMemberRemoval(node, { person: keys[person], at: T(hour) })
const leave = (hour: string) => makeMemberLeave({ room: ROOM, at: T(hour) }, beaLaptop.seed, beaLaptop.proof)
const roles = (roster: Roster | null): Record<string, string> | null =>
  roster === null
    ? null
    : Object.fromEntries(roster.members.map((member) => [Object.entries(keys).find(([, key]) => key === member.person)?.[0] ?? member.person, member.role]))

describe('the makers', () => {
  it('each make a document that passes its check, naming its purpose', () => {
    const epochKey = newEpochKey()
    const docs = [
      [open, 'room-open', null],
      [grant('bea', 'edit', '10:05'), 'member-grant', null],
      [removal('bea', '11:00'), 'member-removal', null],
      [makeEpoch(node, { epoch: 1, at: T('11:00') }), 'epoch', null],
      [leave('12:00'), 'member-leave', keys.bea],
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
    const doc = grant('bea', 'view', '10:05')
    const { sig, ...body } = doc
    expect(body).toEqual({ v: 1, purpose: 'member-grant', subject: keys.bea, role: 'view', issuer: ROOM, issued_at: '2026-12-23T10:05:00Z' })
    expect(sig).toBe(signBytes(node, signingBytes('member-grant', body)))
  })

  it('refuse to make an epoch 0, a node id out of form and a grant for a key out of form', () => {
    expect(() => makeEpoch(node, { epoch: 0, at: T('11:00') })).toThrow('makeEpoch: a reader would refuse the document (malformed).')
    expect(() => makeRoomOpen(node, { owner: keys.ana, node: '../home', at: T('10:00') })).toThrow('(malformed)')
    expect(() => makeMemberGrant(node, { person: 'bea', role: 'edit', at: T('10:00') })).toThrow('(malformed)')
  })

  it('never let a device sign under a purpose the node’s key signs', () => {
    for (const purpose of ['room-open', 'member-grant', 'member-removal', 'epoch']) {
      expect(() => signAs(purpose, { v: 1 }, anaDesktop.seed)).toThrow(`A device never signs under the format's own purpose "${purpose}".`)
    }
  })
})

describe('checkControl', () => {
  it('answers wrong-room for another room’s document, and bad-signature for one changed after signing', () => {
    expect(checkControl(makeMemberGrant(seeds.cai, { person: keys.bea, role: 'edit', at: T('10:05') }), ROOM, NONE)).toEqual({
      ok: false,
      reason: 'wrong-room',
    })
    expect(checkControl({ ...grant('bea', 'view', '10:05'), role: 'edit' }, ROOM, NONE)).toEqual({ ok: false, reason: 'bad-signature' })
  })

  it('answers bad-signature for a grant in the room’s name that a device signed', () => {
    const body = { v: 1, purpose: 'member-grant', issuer: ROOM, subject: keys.bea, role: 'edit', issued_at: '2026-12-23T10:05:00Z' }
    expect(checkControl({ ...body, sig: signBytes(anaDesktop.seed, signingBytes('member-grant', body)) }, ROOM, NONE)).toEqual({
      ok: false,
      reason: 'bad-signature',
    })
  })

  it('answers wrong-person for a device that leaves for someone else, and removed for a removed device', () => {
    const body = { v: 1, room: ROOM, person: keys.ana, left_at: '2026-12-23T12:00:00Z' }
    expect(checkControl({ leave: body, sig: signAs('member-leave', body, beaLaptop.seed), signer: beaLaptop.proof }, ROOM, NONE)).toEqual({
      ok: false,
      reason: 'wrong-person',
    })
    expect(checkControl(leave('12:00'), ROOM, { removals: [removalOf('bea', 'bea-laptop')] })).toEqual({ ok: false, reason: 'removed' })
  })

  it.each([null, 'grant', [], {}, { purpose: 'member-grant' }, { purpose: 'publish-grant', issuer: ROOM }])(
    'answers malformed for %j, and never throws',
    (value) => {
      expect(checkControl(value, ROOM, NONE)).toEqual({ ok: false, reason: 'malformed' })
    },
  )
})

describe('rosterOf', () => {
  it('makes the owner a member who can edit from the open', () => {
    expect(rosterOf(ROOM, [open], NONE)).toEqual({
      room: ROOM,
      node: NODE,
      owner: keys.ana,
      epoch: 0,
      members: [{ person: keys.ana, role: 'edit', since: '2026-12-23T10:00:00Z' }],
    })
  })

  it('adds each person a grant names, with the grant’s role and time, the owner first', () => {
    const roster = rosterOf(ROOM, [open, grant('cai', 'view', '10:06'), grant('bea', 'edit', '10:05')], NONE)
    expect(roster?.members.map((member) => [member.person, member.role, member.since])).toEqual([
      [keys.ana, 'edit', '2026-12-23T10:00:00Z'],
      [keys.bea, 'edit', '2026-12-23T10:05:00Z'],
      [keys.cai, 'view', '2026-12-23T10:06:00Z'],
    ])
    expect(roster === null ? null : [roleOf(roster, keys.bea), roleOf(roster, keys.cai), roleOf(roster, keys['ana-desktop'])]).toEqual(['edit', 'view', null])
  })

  it('takes a member off at a later removal, and back on at a later grant', () => {
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', '10:05'), removal('bea', '11:00')], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', '10:05'), removal('bea', '11:00'), grant('bea', 'view', '12:00')], NONE))).toEqual({
      ana: 'edit',
      bea: 'view',
    })
  })

  it('lets the later time hold, in whichever order the documents arrive', () => {
    const docs = [grant('bea', 'edit', '10:05'), removal('bea', '11:00'), grant('bea', 'view', '12:00'), grant('cai', 'edit', '10:10'), removal('cai', '10:20')]
    const orders = [docs, [...docs].reverse(), [docs[2], docs[0], docs[4], docs[1], docs[3]]]
    for (const order of orders) expect(roles(rosterOf(ROOM, [open, ...order], NONE))).toEqual({ ana: 'edit', bea: 'view' })
  })

  it('takes a member off at their own leave, and the leave counts for nothing once its device is removed', () => {
    const controls = [open, grant('bea', 'edit', '10:05'), leave('12:00')]
    expect(roles(rosterOf(ROOM, controls, NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, controls, { removals: [removalOf('bea', 'bea-laptop')] }))).toEqual({ ana: 'edit', bea: 'edit' })
    expect(roles(rosterOf(ROOM, [open, leave('10:00'), grant('bea', 'edit', '10:05')], NONE))).toEqual({ ana: 'edit', bea: 'edit' })
  })

  it('gives a tie to the removal over a grant, to a leave over a grant, and to view over edit', () => {
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', '11:00'), removal('bea', '11:00')], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, removal('bea', '11:00'), grant('bea', 'edit', '11:00')], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, leave('11:00'), grant('bea', 'edit', '11:00')], NONE))).toEqual({ ana: 'edit' })
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'edit', '11:00'), grant('bea', 'view', '11:00')], NONE))).toEqual({ ana: 'edit', bea: 'view' })
    expect(roles(rosterOf(ROOM, [open, grant('bea', 'view', '11:00'), grant('bea', 'edit', '11:00')], NONE))).toEqual({ ana: 'edit', bea: 'view' })
  })

  it('reads the highest epoch an epoch document started', () => {
    const controls = [open, makeEpoch(node, { epoch: 2, at: T('12:00') }), makeEpoch(node, { epoch: 1, at: T('11:00') })]
    expect(rosterOf(ROOM, controls, NONE)?.epoch).toBe(2)
  })

  it('lets a forged document, another room’s and a second open change nothing', () => {
    const forged = { ...grant('cai', 'view', '10:05'), role: 'edit' }
    const otherOpen = makeRoomOpen(node, { owner: keys.cai, node: NODE, at: T('09:00') })
    const otherRoom = makeMemberGrant(seeds.cai, { person: keys.bea, role: 'edit', at: T('10:05') })
    expect(roles(rosterOf(ROOM, [open, forged, otherOpen, otherRoom], NONE))).toEqual({ ana: 'edit' })
  })

  it('answers null when the first document is no open of the room', () => {
    expect(rosterOf(ROOM, [], NONE)).toBeNull()
    expect(rosterOf(ROOM, [grant('bea', 'edit', '10:05'), open], NONE)).toBeNull()
    expect(rosterOf(keys.cai, [open], NONE)).toBeNull()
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

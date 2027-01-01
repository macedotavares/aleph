import { createHash } from 'node:crypto'
import {
  MEMBER_GRANT_PURPOSE,
  NODE_AUDIENCE_PURPOSE,
  type ControlRefusal,
  type DeviceRemoval,
  type JoinRefusal,
  type HelloRefusal,
  type JoinAnswerReason,
  type JoinAnswerRefusal,
  type OwnerWrap,
  type OwnerWrapRefusal,
  type PublicKeyHex,
  type RecordRefusal,
  type Roster,
  type SignerProof,
} from '@aleph/shared'
import { boxKeyOf, boxSeedOf, OWNER_WRAP_INFO, wrapWith } from './box.js'
import { signChange } from './change.js'
import { signBytes } from './keys.js'
import { invitationVectors, type InvitationVector } from './inbox-vector-build.js'
import { makeProfile, signProfile } from './profile.js'
import { sealChangeWith } from './sealed-change.js'
import { signingBytes, stampOf } from './shapes.js'
import {
  joinProofOf,
  makeEpoch,
  makeJoinAnswerWith,
  makeJoinRequestWith,
  makeMemberAccept,
  makeMemberGrant,
  makeMemberLeave,
  makeMemberRemoval,
  makeNodeAudience,
  makeOwnerWrapWith,
  makeRelayHello,
  makeRoomOpen,
  makeWrapWith,
  type Invitation,
} from './shared-node.js'
import { signAs } from './statements.js'
import { at, broken, bytesOfText, keys, nonceOf, oneTimeOf, parties, proofOf, removalOf, seeds, type PartyName } from './vector-parties.js'
import type { VectorParty } from './vector-check.js'

// Makes the vectors of a shared node (docs/formats/shared-node.md), for the test that writes and
// holds packages/shared/fixtures/shared-node-vectors.json. It is exported from no index. The
// parties are N2's: Ana owns the shared node whose key is `bookshops`, Bea is a member and Cai
// a stranger. Every secret a case needs (a content key, an invitation's secret, a box's
// one-time key and a nonce) is the SHA-256 of a fixed text, so the file holds the texts and the
// same bytes come out at every run. Every name and text is invented.

/** The texts whose SHA-256 is each content key, invitation secret, one-time key or nonce. */
const TEXTS = {
  epoch0: 'aleph test epoch 0',
  epoch1: 'aleph test epoch 1',
  invitation: 'aleph test invitation 1',
  other: 'aleph test invitation 2',
} as const

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex')

const ROOM = keys.bookshops
/** N2's shared node's block. */
const NODE = '019b4f2a-7c00-7000-8000-000000000005'
const OPENED_AT = '2026-12-23T10:00:00Z'
const GRANTED_AT = '2026-12-23T10:05:00Z'
const OPENED = at(OPENED_AT)
const GRANTED = at(GRANTED_AT)
const LEFT = at('2026-12-23T18:00:00Z')
const ACCEPTED = at('2026-12-23T10:20:00Z')
const REMOVED = at('2026-12-24T09:00:00Z')
const INVITE = '0f1e2d3c4b5a69788796a5b4c3d2e1f0'
const CHALLENGE = createHash('sha256').update('aleph test challenge 1', 'utf8').digest('hex')
const RELAY = 'wss://relay.example'
/** 89 fixed bytes, the size of a keystroke's update in the spike, which stand for Loro's. */
const UPDATE = new Uint8Array(89).map((_, i) => (i * 7) % 256)
const PEER = '12345678901234567890'
const BEA_LAPTOP = 'bea-laptop'
/** Two refusals that documents, answers and owner wraps share. */
const WRONG_ROOM = 'wrong-room'
const BAD_SIGNATURE = 'bad-signature'
const ANA_DESKTOP = 'ana-desktop'
const ANA_LAPTOP = 'ana-laptop'

const by = (person: PartyName, device: PartyName): { seed: Uint8Array; proof: SignerProof } => ({ seed: seeds[device], proof: proofOf(person, device) })
const anaDesktop = by('ana', 'ana-desktop')
const anaLaptop = by('ana', 'ana-laptop')
const beaLaptop = by('bea', BEA_LAPTOP)
const caiLaptop = by('cai', 'cai-laptop')
const brokenStatement = (signer: SignerProof): SignerProof => ({ ...signer, statement: { ...signer.statement, sig: broken(signer.statement.sig) } })

const invitation: Invitation = { node: ROOM, invite: INVITE, secret: hex(bytesOfText(TEXTS.invitation)) }

/** A conversion of one party's ed25519 key: the X25519 public key it converts to, and the X25519 scalar its seed gives. */
interface ConversionVector {
  party: string
  x25519_public: string
  x25519_scalar: string
}
/** One control document, checked against `room` with `removals`. A case that passes names its purpose and its signer's person. */
interface DocumentVector {
  name: string
  says: string
  room: PublicKeyHex
  doc: object
  removals: DeviceRemoval[]
  expect: 'ok' | ControlRefusal
  purpose?: string
  person?: PublicKeyHex | null
}
/** A room's control log in the relay's order, and the roster it leaves, null for none. */
interface RosterVector {
  name: string
  says: string
  room: PublicKeyHex
  controls: object[]
  removals: DeviceRemoval[]
  expect: Roster | null
}
/** A wrap opened by the party `opener`, with the content key's text it holds, or null where it doesn't open. */
interface WrapVector {
  name: string
  says: string
  wrap: object
  opener: string
  expect_text: string | null
}
/** A request to join, checked against the invitation whose secret is the SHA-256 of `invitation_text`. */
interface JoinVector {
  name: string
  says: string
  request: object
  invitation: { node: PublicKeyHex; invite: string; invitation_text: string }
  removals: DeviceRemoval[]
  expect: 'ok' | JoinRefusal
  person?: PublicKeyHex
  card_name?: string
}
/**
 * The node's answer to a request its invitation can't take, checked against `room`. A case that
 * passes names the person it answers and its reason, and the name on the card it carries as the
 * party `opener` opens it: null where it holds none, or none that opens with that key.
 */
interface AnswerVector {
  name: string
  says: string
  room: PublicKeyHex
  answer: object
  opener: string
  expect: 'ok' | JoinAnswerRefusal
  person?: PublicKeyHex
  reason?: JoinAnswerReason
  card_name?: string | null
}
/** A record with its sealed bytes, checked against `roster` and opened with the content key whose text is `content_text`. */
interface RecordVector {
  name: string
  says: string
  signed: object
  sealed_hex: string
  content_text: string
  roster: Roster
  removals: DeviceRemoval[]
  expect: 'ok' | RecordRefusal
  bytes_hex?: string
}
/** A device's hello, checked against a challenge and a relay's address. */
interface HelloVector {
  name: string
  says: string
  hello: object
  challenge: string
  relay: string
  removals: DeviceRemoval[]
  expect: 'ok' | HelloRefusal
  person?: PublicKeyHex
}
/**
 * An owner wrap, checked against `room`, then opened by the party `opener`. `opens` says whether
 * that party's seed opens its box to the seed of the node's own key, which is the party
 * `bookshops`'s, whatever the check answered: the check needs no seed, and the opening no
 * signature.
 */
interface OwnerWrapVector {
  name: string
  says: string
  room: PublicKeyHex
  wrap: object
  opener: string
  expect: 'ok' | OwnerWrapRefusal
  to?: PublicKeyHex
  opens: boolean
}
/** The whole file. */
export interface SharedNodeVectors {
  v: 1
  parties: Record<string, VectorParty>
  texts: typeof TEXTS
  conversions: ConversionVector[]
  documents: DocumentVector[]
  rosters: RosterVector[]
  wraps: WrapVector[]
  joins: JoinVector[]
  answers: AnswerVector[]
  records: RecordVector[]
  hellos: HelloVector[]
  owner_wraps: OwnerWrapVector[]
  invitations: InvitationVector[]
}

function conversionVectors(): ConversionVector[] {
  return (Object.keys(seeds) as PartyName[]).map((party) => ({ party, x25519_public: hex(boxKeyOf(keys[party])), x25519_scalar: hex(boxSeedOf(seeds[party])) }))
}

/** The instance the bookshops' public page stands on. */
const INSTANCE = 'aleph.example'
const AUDIENCE = NODE_AUDIENCE_PURPOSE

/** The documents of a room the cases are made of. */
function roomDocuments() {
  const node = seeds.bookshops
  return {
    open: makeRoomOpen(node, { owner: keys.ana, node: NODE, at: OPENED }),
    beaEdits: makeMemberGrant(node, { person: keys.bea, role: 'edit', seq: 1, at: GRANTED }),
    caiViews: makeMemberGrant(node, { person: keys.cai, role: 'view', seq: 2, at: GRANTED }),
    beaRemoved: makeMemberRemoval(node, { person: keys.bea, seq: 3, at: REMOVED }),
    epoch1: makeEpoch(node, { epoch: 1, seq: 4, at: REMOVED }),
    everyone: makeNodeAudience(node, { domain: INSTANCE, seq: 6, at: REMOVED }),
    peopleAlone: makeNodeAudience(node, { domain: null, seq: 7, at: REMOVED }),
    beaLeaves: makeMemberLeave({ room: ROOM, grant: 1, at: LEFT }, beaLaptop.seed, beaLaptop.proof),
    beaAccepts: makeMemberAccept({ room: ROOM, grant: 1, at: ACCEPTED }, beaLaptop.seed, beaLaptop.proof),
    wrapForBea: makeWrapWith({ room: ROOM, to: keys.bea, kind: 'person', epoch: 0, epochKey: bytesOfText(TEXTS.epoch0) }, anaDesktop.seed, anaDesktop.proof, {
      oneTime: oneTimeOf('bea'),
      nonce: nonceOf('wrap bea'),
    }),
    wrapForBeaLaptop: makeWrapWith(
      { room: ROOM, to: keys[BEA_LAPTOP], kind: 'device', epoch: 0, epochKey: bytesOfText(TEXTS.epoch0) },
      anaDesktop.seed,
      anaDesktop.proof,
      { oneTime: oneTimeOf(BEA_LAPTOP), nonce: nonceOf('wrap bea-laptop') },
    ),
  }
}

/** A statement of the room signed by `signerSeed` as it stands, whatever a maker would refuse in it. A field given as undefined is left out. */
function signedAsItStands(signerSeed: Uint8Array, purpose: string, fields: Record<string, unknown>): object {
  const all: Record<string, unknown> = { v: 1, purpose, issuer: ROOM, issued_at: GRANTED_AT, ...fields }
  const body = Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined))
  return { ...body, sig: signBytes(signerSeed, signingBytes(purpose, body)) }
}

/** A grant of edit to Bea, numbered 1, signed by `signerSeed` as it stands, whatever its issuer says. */
function grantSignedBy(signerSeed: Uint8Array, fields: Record<string, unknown>): object {
  return signedAsItStands(signerSeed, MEMBER_GRANT_PURPOSE, { seq: 1, subject: keys.bea, role: 'edit', ...fields })
}

function documentVectors(): DocumentVector[] {
  const d = roomDocuments()
  const ok = (name: string, says: string, doc: object, purpose: string, person: PublicKeyHex | null): DocumentVector => ({
    name,
    says,
    room: ROOM,
    doc,
    removals: [],
    expect: 'ok',
    purpose,
    person,
  })
  const no = (name: string, says: string, doc: object, expect: ControlRefusal, removals: DeviceRemoval[] = []): DocumentVector => ({
    name,
    says,
    room: ROOM,
    doc,
    removals,
    expect,
  })
  const leaveBody = d.beaLeaves.leave
  return [
    ok('open', 'The node’s key opens its room, for Ana.', d.open, 'room-open', null),
    ok('grant', 'The node’s key makes Bea a member who can edit.', d.beaEdits, 'member-grant', null),
    ok('removal', 'The node’s key takes Bea’s membership back.', d.beaRemoved, 'member-removal', null),
    ok('epoch', 'The node’s key starts epoch 1.', d.epoch1, 'epoch', null),
    ok('leave', 'Bea’s laptop leaves the room for Bea.', d.beaLeaves, 'member-leave', keys.bea),
    ok('wrap', 'Ana’s desktop wraps epoch 0’s key for Bea.', d.wrapForBea, 'wrap', keys.ana),
    ok('audience-everyone', 'The node’s key says everyone can view the node, on an instance.', d.everyone, AUDIENCE, null),
    ok('audience-people', 'The node’s key says only its people can open the node.', d.peopleAlone, AUDIENCE, null),
    no(
      'audience-by-device',
      'An audience in the room’s name, signed by Bea’s laptop, who can edit.',
      signedAsItStands(beaLaptop.seed, AUDIENCE, { seq: 9, audience: 'everyone', domain: INSTANCE }),
      BAD_SIGNATURE,
    ),
    no('audience-no-domain', 'Everyone, with no instance named.', signedAsItStands(seeds.bookshops, AUDIENCE, { seq: 9, audience: 'everyone' }), 'malformed'),
    no(
      'audience-people-on-a-domain',
      'Only its people, with an instance named.',
      signedAsItStands(seeds.bookshops, AUDIENCE, { seq: 9, audience: 'people', domain: INSTANCE }),
      'malformed',
    ),
    no('grant-malformed', 'A grant whose role is admin, signed as it stands.', grantSignedBy(seeds.bookshops, { role: 'admin' }), 'malformed'),
    no('epoch-zero', 'An epoch document for epoch 0, which the open starts.', { ...d.epoch1, epoch: 0 }, 'malformed'),
    no('grant-unnumbered', 'A grant with no number, signed by the node’s key as it stands.', grantSignedBy(seeds.bookshops, { seq: undefined }), 'malformed'),
    no('grant-zero', 'A grant numbered 0, which is the open’s number.', grantSignedBy(seeds.bookshops, { seq: 0 }), 'malformed'),
    no(
      'open-numbered',
      'An open numbered 1, signed by the node’s key as it stands.',
      signedAsItStands(seeds.bookshops, 'room-open', { seq: 1, subject: keys.ana, node: NODE, issued_at: OPENED_AT }),
      'malformed',
    ),
    no(
      'grant-other-room',
      'A grant by Cai’s key, checked against the bookshops room.',
      makeMemberGrant(seeds.cai, { person: keys.bea, role: 'edit', seq: 1, at: GRANTED }),
      WRONG_ROOM,
    ),
    no('grant-tampered', 'Cai’s view grant turned into edit after signing.', { ...d.caiViews, role: 'edit' }, BAD_SIGNATURE),
    no('grant-by-device', 'A grant in the room’s name, signed by Ana’s desktop.', grantSignedBy(seeds['ana-desktop'], {}), BAD_SIGNATURE),
    no(
      'leave-bad-statement',
      'One character of the leave’s statement’s signature changed.',
      { ...d.beaLeaves, signer: brokenStatement(beaLaptop.proof) },
      'bad-statement',
    ),
    no(
      'leave-wrong-device',
      'A leave whose proof names Ana’s laptop.',
      { ...d.beaLeaves, signer: { ...beaLaptop.proof, device: keys['ana-laptop'] } },
      'wrong-device',
    ),
    no('leave-removed', 'A leave by Bea’s laptop, which Bea has removed.', d.beaLeaves, 'removed', [removalOf('bea', BEA_LAPTOP)]),
    no(
      'leave-for-another',
      'Bea’s laptop leaves for Ana.',
      { leave: { ...leaveBody, person: keys.ana }, sig: signAs('member-leave', { ...leaveBody, person: keys.ana }, beaLaptop.seed), signer: beaLaptop.proof },
      'wrong-person',
    ),
    no('leave-no-grant', 'A leave that names no grant, signed by Bea’s laptop as it stands.', leaveNamingNothing(leaveBody), 'malformed'),
    ok('accept', 'Bea’s laptop says she took the node, naming her grant, number 1.', d.beaAccepts, 'member-accept', keys.bea),
    no('accept-for-another', 'Bea’s laptop accepts for Cai.', acceptBy(beaLaptop, { person: keys.cai, grant: 2 }), 'wrong-person'),
    no('accept-no-grant', 'An accept that names no grant, signed by Bea’s laptop as it stands.', acceptBy(beaLaptop, { grant: undefined }), 'malformed'),
    no('accept-removed', 'An accept by Bea’s laptop, which Bea has removed.', d.beaAccepts, 'removed', [removalOf('bea', BEA_LAPTOP)]),
  ]
}

/** An accept of the room signed by `device` as it stands, for Bea's grant number 1 unless `fields` says otherwise. A field given as undefined is left out. */
function acceptBy(device: { seed: Uint8Array; proof: SignerProof }, fields: Record<string, unknown>): object {
  const all: Record<string, unknown> = { v: 1, room: ROOM, person: keys.bea, grant: 1, accepted_at: stampOf(ACCEPTED), ...fields }
  const body = Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined))
  return { accept: body, sig: signAs('member-accept', body, device.seed), signer: device.proof }
}

/** A leave whose body has no `grant`, signed by Bea's laptop as it stands. */
function leaveNamingNothing(leaveBody: { grant: number }): object {
  const { grant: _grant, ...body } = leaveBody
  return { leave: body, sig: signAs('member-leave', body, beaLaptop.seed), signer: beaLaptop.proof }
}

/** A roster's member, with the number of the grant that holds for them, and whether the log says they took the node. */
const member = (person: PublicKeyHex, role: 'edit' | 'view', seq: number, since: string, accepted = false) => ({ person, role, seq, since, accepted })
/** Ana in a roster of her room: its owner, who needs no accept. */
const ANA_OWNS = member(keys.ana, 'edit', 0, OPENED_AT, true)
/** The roster a case expects of the bookshops room. */
const rosterWith = (epoch: number, seq: number, ...members: Roster['members']): Roster => ({ room: ROOM, node: NODE, owner: keys.ana, epoch, seq, members })
const rosterCase = (name: string, says: string, controls: object[], expect: Roster | null, removals: DeviceRemoval[] = []): RosterVector => ({
  name,
  says,
  room: ROOM,
  controls,
  removals,
  expect,
})
const AGAIN_AT = '2026-12-25T09:00:00Z'
/** Bea named again with view, as the node's key's statement number 5. */
const beaNamedAgain = () => makeMemberGrant(seeds.bookshops, { person: keys.bea, role: 'view', seq: 5, at: at(AGAIN_AT) })

/** The cases of an accept (rule 5 of the roster): when the log says a member took the node. */
function acceptRosterVectors(): RosterVector[] {
  const d = roomDocuments()
  const beaAgain = beaNamedAgain()
  const bea = (accepted: boolean) => member(keys.bea, 'edit', 1, GRANTED_AT, accepted)
  const beaAfter = (accepted: boolean) => member(keys.bea, 'view', 5, AGAIN_AT, accepted)
  return [
    rosterCase('accepted', 'Bea’s laptop accepted her grant: she took the node.', [d.open, d.beaEdits, d.beaAccepts], rosterWith(0, 1, ANA_OWNS, bea(true))),
    rosterCase(
      'accept-before-its-grant',
      'The accept arrives before the grant it names: the answer is the same in every order.',
      [d.open, d.beaAccepts, d.beaEdits],
      rosterWith(0, 1, ANA_OWNS, bea(true)),
    ),
    rosterCase(
      'accepted-then-role-changed',
      'Bea accepted grant 1 and her role changed with grant 5: the accept still counts.',
      [d.open, d.beaEdits, d.beaAccepts, beaAgain],
      rosterWith(0, 5, ANA_OWNS, beaAfter(true)),
    ),
    rosterCase(
      'accept-of-no-grant',
      'Bea’s accept names number 2, which is Cai’s grant: it counts for nothing.',
      [d.open, d.beaEdits, d.caiViews, acceptBy(beaLaptop, { grant: 2 })],
      rosterWith(0, 2, ANA_OWNS, bea(false), member(keys.cai, 'view', 2, GRANTED_AT)),
    ),
    rosterCase(
      'accepted-removed-named-again',
      'Bea accepted grant 1, was removed and is named again: she owes a new accept.',
      [d.open, d.beaEdits, d.beaAccepts, d.beaRemoved, beaAgain],
      rosterWith(0, 5, ANA_OWNS, beaAfter(false)),
    ),
    rosterCase(
      'accepted-again',
      'Named again, Bea accepts grant 5.',
      [d.open, d.beaEdits, d.beaAccepts, d.beaRemoved, beaAgain, acceptBy(beaLaptop, { grant: 5 })],
      rosterWith(0, 5, ANA_OWNS, beaAfter(true)),
    ),
    rosterCase(
      'accepted-left-named-again',
      'Bea accepted grant 1, left and is named again: she owes a new accept.',
      [d.open, d.beaEdits, d.beaAccepts, d.beaLeaves, beaAgain],
      rosterWith(0, 5, ANA_OWNS, beaAfter(false)),
    ),
    rosterCase(
      'accept-removed-device',
      'Bea’s accept is by a laptop she has removed, so it counts for nothing.',
      [d.open, d.beaEdits, d.beaAccepts],
      rosterWith(0, 1, ANA_OWNS, bea(false)),
      [removalOf('bea', BEA_LAPTOP)],
    ),
    rosterCase(
      'accept-signed-for-another',
      'Bea’s laptop accepts for Cai, which fails its check: Cai hasn’t accepted.',
      [d.open, d.caiViews, acceptBy(beaLaptop, { person: keys.cai, grant: 2 })],
      rosterWith(0, 2, ANA_OWNS, member(keys.cai, 'view', 2, GRANTED_AT)),
    ),
  ]
}

/** The cases of who can open the node beside its members (rule 8 of the roster). */
function audienceRosterVectors(): RosterVector[] {
  const d = roomDocuments()
  const bea = member(keys.bea, 'edit', 1, GRANTED_AT)
  const everyone = (seq: number): Roster => ({ ...rosterWith(0, seq, ANA_OWNS, bea), everyone: { domain: INSTANCE } })
  const forged = signedAsItStands(beaLaptop.seed, AUDIENCE, { seq: 9, audience: 'everyone', domain: INSTANCE })
  return [
    rosterCase('everyone', 'Ana made the node public.', [d.open, d.beaEdits, d.everyone], everyone(6)),
    rosterCase(
      'everyone-then-people',
      'Ana made the node public and took its page down, in either order.',
      [d.open, d.beaEdits, d.peopleAlone, d.everyone],
      rosterWith(0, 7, ANA_OWNS, bea),
    ),
    rosterCase(
      'tie-audience',
      'Two of Ana’s computers say one thing each at one number: the narrower audience holds.',
      [d.open, d.beaEdits, makeNodeAudience(seeds.bookshops, { domain: null, seq: 6, at: REMOVED }), d.everyone],
      rosterWith(0, 6, ANA_OWNS, bea),
    ),
    rosterCase(
      'forged-audience',
      'Bea’s laptop says everyone can view the node: it counts for nothing.',
      [d.open, d.beaEdits, forged],
      rosterWith(0, 1, ANA_OWNS, bea),
    ),
  ]
}

function rosterVectors(): RosterVector[] {
  const d = roomDocuments()
  const node = seeds.bookshops
  const roster = rosterWith
  const ana = ANA_OWNS
  const vector = rosterCase
  const beaAgain = beaNamedAgain()
  const beaViewsAtOne = makeMemberGrant(node, { person: keys.bea, role: 'view', seq: 1, at: GRANTED })
  const beaEditsAtThree = makeMemberGrant(node, { person: keys.bea, role: 'edit', seq: 3, at: REMOVED })
  // Two changes of Bea's role signed in the second of her first grant.
  const beaViewsSix = makeMemberGrant(node, { person: keys.bea, role: 'view', seq: 6, at: GRANTED })
  const beaEditsSeven = makeMemberGrant(node, { person: keys.bea, role: 'edit', seq: 7, at: GRANTED })
  const bea = (role: 'edit' | 'view', seq: number, since: string) => member(keys.bea, role, seq, since)
  return [
    vector('open-only', 'A room with its open alone: Ana, who can edit.', [d.open], roster(0, 0, ana)),
    vector(
      'grants',
      'Bea can edit and Cai can view.',
      [d.open, d.beaEdits, d.caiViews],
      roster(0, 2, ana, bea('edit', 1, GRANTED_AT), member(keys.cai, 'view', 2, GRANTED_AT)),
    ),
    vector('removed', 'Bea is removed and a new epoch starts.', [d.open, d.beaEdits, d.beaRemoved, d.epoch1], roster(1, 4, ana)),
    vector(
      'removal-before-grant',
      'The removal arrives before the grant it takes back: the higher number holds.',
      [d.open, d.beaRemoved, d.beaEdits],
      roster(0, 3, ana),
    ),
    vector(
      'granted-again',
      'Bea is removed and named again, with view. A device that follows the room meets the removal first, and reads this roster once the relay says caught-up.',
      [d.open, d.beaEdits, d.beaRemoved, beaAgain],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector('tie-removal', 'A grant and a removal with one number: the removal holds.', [d.open, beaEditsAtThree, d.beaRemoved], roster(0, 3, ana)),
    vector(
      'tie-roles',
      'An edit and a view grant with one number, as two of the owner’s computers sign before either hears the other: view holds.',
      [d.open, d.beaEdits, beaViewsAtOne],
      roster(0, 1, ana, bea('view', 1, GRANTED_AT)),
    ),
    vector(
      'one-second',
      'Three statements about Bea signed in one second, arriving out of order: number 7 holds, and she can edit.',
      [d.open, beaEditsSeven, d.beaEdits, beaViewsSix],
      roster(0, 7, ana, bea('edit', 7, GRANTED_AT)),
    ),
    vector(
      'number-over-time',
      'Bea’s removal is number 3 and carries a later time than her view grant, which is number 5: the grant holds, because no time is compared.',
      [d.open, beaAgain, d.beaEdits, makeMemberRemoval(node, { person: keys.bea, seq: 3, at: at('2026-12-26T09:00:00Z') })],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector('left', 'Bea leaves after her grant, and her leave names it.', [d.open, d.beaEdits, d.beaLeaves], roster(0, 1, ana)),
    vector(
      'left-then-granted',
      'Bea leaves and is named again with a higher number: she is a member.',
      [d.open, d.beaEdits, d.beaLeaves, beaAgain],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector(
      'leave-of-an-earlier-grant',
      'Bea’s leave gives up grant 1 and arrives after grant 5 named her again: she is a member under 5.',
      [d.open, d.beaEdits, beaAgain, d.beaLeaves],
      roster(0, 5, ana, bea('view', 5, AGAIN_AT)),
    ),
    vector(
      'leave-removed-device',
      'Bea’s leave is by a laptop she has removed, so it counts for nothing.',
      [d.open, d.beaEdits, d.beaLeaves],
      roster(0, 1, ana, bea('edit', 1, GRANTED_AT)),
      [removalOf('bea', BEA_LAPTOP)],
    ),
    vector('forged-grant', 'A grant signed by Ana’s desktop counts for nothing.', [d.open, grantSignedBy(seeds['ana-desktop'], {})], roster(0, 0, ana)),
    vector(
      'unnumbered-grant',
      'A grant with no number, signed by the node’s key, counts for nothing.',
      [d.open, grantSignedBy(seeds.bookshops, { seq: undefined })],
      roster(0, 0, ana),
    ),
    vector('no-open', 'A log whose first document is a grant opens no room.', [d.beaEdits, d.open], null),
    ...acceptRosterVectors(),
    ...audienceRosterVectors(),
  ]
}

function wrapVectors(): WrapVector[] {
  const d = roomDocuments()
  const box = d.wrapForBea.wrap.box
  const changed = Buffer.from(box, 'base64')
  changed[50] = (changed[50] ?? 0) ^ 1
  return [
    { name: 'by-person', says: 'The wrap for Bea, opened with Bea’s person key.', wrap: d.wrapForBea, opener: 'bea', expect_text: TEXTS.epoch0 },
    {
      name: 'by-device',
      says: 'The wrap for Bea’s laptop, opened with its device key.',
      wrap: d.wrapForBeaLaptop,
      opener: BEA_LAPTOP,
      expect_text: TEXTS.epoch0,
    },
    { name: 'wrong-key', says: 'The wrap for Bea, opened with Cai’s key.', wrap: d.wrapForBea, opener: 'cai', expect_text: null },
    { name: 'device-not-person', says: 'The wrap for Bea, opened with her laptop’s key.', wrap: d.wrapForBea, opener: BEA_LAPTOP, expect_text: null },
    {
      name: 'changed-byte',
      says: 'The wrap for Bea with one byte of its ciphertext changed.',
      wrap: { ...d.wrapForBea, wrap: { ...d.wrapForBea.wrap, box: changed.toString('base64') } },
      opener: 'bea',
      expect_text: null,
    },
  ]
}

function joinVectors(): JoinVector[] {
  const card = signProfile(makeProfile({ author: keys.bea, name: 'Bea Sousa', issuedAt: GRANTED }), beaLaptop.seed, beaLaptop.proof)
  const request = makeJoinRequestWith({ link: invitation, card, at: GRANTED }, beaLaptop.seed, beaLaptop.proof, nonceOf('join'))
  const asked = { node: ROOM, invite: INVITE, invitation_text: TEXTS.invitation }
  const ok: JoinVector = {
    name: 'join',
    says: 'Bea asks to join by Ana’s invitation.',
    request,
    invitation: asked,
    removals: [],
    expect: 'ok',
    person: keys.bea,
    card_name: 'Bea Sousa',
  }
  const no = (name: string, says: string, value: object, expect: JoinRefusal, over: Partial<JoinVector> = {}): JoinVector => ({
    name,
    says,
    request: value,
    invitation: asked,
    removals: [],
    expect,
    ...over,
  })
  // Cai's card, sealed and proved with the right secret and signed by Bea's laptop: only the card is wrong.
  const caiCard = signProfile(makeProfile({ author: keys.cai, name: 'Cai Rocha', issuedAt: GRANTED }), caiLaptop.seed, caiLaptop.proof)
  const caiAsBea = makeJoinRequestWith({ link: invitation, card: caiCard, at: GRANTED }, caiLaptop.seed, caiLaptop.proof, nonceOf('join cai'))
  const { proof: _proof, ...unproved } = { ...request.request, card: caiAsBea.request.card }
  const forged = { ...unproved, proof: joinProofOf(unproved, invitation) }
  return [
    ok,
    no('join-malformed', 'A request whose invitation id is short.', { ...request, request: { ...request.request, invite: '0f1e' } }, 'malformed'),
    no('join-other-room', 'Bea’s request, checked against another room.', request, WRONG_ROOM, { invitation: { ...asked, node: keys.cai } }),
    no('join-other-invite', 'Bea’s request, checked against another invitation.', request, 'wrong-invite', {
      invitation: { ...asked, invite: '00000000000000000000000000000001' },
    }),
    no(
      'join-tampered',
      'The request’s time moved after signing.',
      { ...request, request: { ...request.request, requested_at: '2026-12-23T10:05:01Z' } },
      BAD_SIGNATURE,
    ),
    no('join-removed', 'A request by Bea’s laptop, which Bea has removed.', request, 'removed', { removals: [removalOf('bea', BEA_LAPTOP)] }),
    no(
      'join-wrong-person',
      'Bea’s laptop asks for Cai.',
      { ...request, request: { ...request.request, person: keys.cai }, sig: signAs('join-request', { ...request.request, person: keys.cai }, beaLaptop.seed) },
      'wrong-person',
    ),
    no('join-other-secret', 'Bea’s request, checked with another invitation’s secret.', request, 'bad-proof', {
      invitation: { ...asked, invitation_text: TEXTS.other },
    }),
    no(
      'join-another-card',
      'Bea’s request carrying Cai’s card, sealed and proved with the right secret.',
      { ...request, request: forged, sig: signAs('join-request', forged, beaLaptop.seed) },
      'bad-card',
    ),
  ]
}

function answerVectors(): AnswerVector[] {
  const card = signProfile(makeProfile({ author: keys.ana, name: 'Ana Lima', issuedAt: OPENED }), anaDesktop.seed, anaDesktop.proof)
  const toCai = { person: keys.cai, device: keys['cai-laptop'], invite: INVITE, at: GRANTED }
  const used = makeJoinAnswerWith(seeds.bookshops, { ...toCai, answer: 'used', card }, { oneTime: oneTimeOf('answer'), nonce: nonceOf('answer') })
  const ended = makeJoinAnswerWith(seeds.bookshops, { ...toCai, answer: 'ended', card: null }, { oneTime: oneTimeOf('ended'), nonce: nonceOf('ended') })
  const vector = (name: string, says: string, answer: object, expect: 'ok' | JoinAnswerRefusal, over: Partial<AnswerVector> = {}): AnswerVector => ({
    name,
    says,
    room: ROOM,
    answer,
    opener: 'cai-laptop',
    expect,
    ...over,
  })
  const answered = { person: keys.cai, reason: 'used' as const }
  return [
    vector('answer-used', 'Ana’s node tells Cai the invitation was used, with Ana’s card for Cai’s laptop.', used, 'ok', {
      ...answered,
      card_name: 'Ana Lima',
    }),
    vector('answer-ended', 'Ana’s node tells Cai the invitation ended, with no card.', ended, 'ok', { person: keys.cai, reason: 'ended', card_name: null }),
    vector('answer-other-device', 'The answer to Cai, opened with Bea’s laptop’s key.', used, 'ok', { ...answered, opener: BEA_LAPTOP, card_name: null }),
    vector('answer-malformed', 'An answer whose reason is no reason.', { ...used, answer: 'maybe' }, 'malformed'),
    vector('answer-other-room', 'The answer to Cai, checked against Cai’s own key as a room.', used, WRONG_ROOM, { room: keys.cai }),
    vector('answer-tampered', 'The answer to Cai, turned to Bea after signing.', { ...used, subject: keys.bea }, BAD_SIGNATURE),
  ]
}

function recordVectors(): RecordVector[] {
  const epoch0 = bytesOfText(TEXTS.epoch0)
  const input = { room: ROOM, author: keys.ana, epoch: 0, kind: 'update' as const, peer: PEER, bytes: UPDATE }
  const record = sealChangeWith(input, epoch0, anaDesktop.seed, anaDesktop.proof, nonceOf('record'))
  const checkpoint = sealChangeWith({ ...input, kind: 'checkpoint' }, epoch0, anaDesktop.seed, anaDesktop.proof, nonceOf('checkpoint'))
  const byLaptop = sealChangeWith(input, epoch0, anaLaptop.seed, anaLaptop.proof, nonceOf('laptop'))
  const byBea = sealChangeWith({ ...input, author: keys.bea }, epoch0, beaLaptop.seed, beaLaptop.proof, nonceOf('bea'))
  const byCai = sealChangeWith({ ...input, author: keys.cai }, epoch0, caiLaptop.seed, caiLaptop.proof, nonceOf('cai'))
  const late = sealChangeWith({ ...input, epoch: 1 }, bytesOfText(TEXTS.epoch1), anaDesktop.seed, anaDesktop.proof, nonceOf('late'))
  // The desktop's sealed bytes in an envelope Ana's laptop signs: the seal was made under the desktop's key.
  const resigned = signChange({ room: ROOM, author: keys.ana, bytes: record.sealed, epoch: 0, kind: 'update', peer: PEER }, anaLaptop.seed, anaLaptop.proof)
  const noPeer = signChange({ room: ROOM, author: keys.ana, bytes: record.sealed, epoch: 0, kind: 'update' }, anaDesktop.seed, anaDesktop.proof)
  const changed = Uint8Array.from(record.sealed)
  changed[20] = (changed[20] ?? 0) ^ 1
  const roster: Roster = rosterWith(0, 1, ANA_OWNS, member(keys.bea, 'view', 1, GRANTED_AT))
  const vector = (
    name: string,
    says: string,
    sealed: { signed: object; sealed: Uint8Array },
    expect: 'ok' | RecordRefusal,
    over: Partial<RecordVector> = {},
  ): RecordVector => ({
    name,
    says,
    signed: sealed.signed,
    sealed_hex: hex(sealed.sealed),
    content_text: TEXTS.epoch0,
    roster,
    removals: [],
    expect,
    ...(expect === 'ok' ? { bytes_hex: hex(UPDATE) } : {}),
    ...over,
  })
  return [
    vector('record', 'An update by Ana’s desktop at epoch 0.', record, 'ok'),
    vector('checkpoint', 'A checkpoint by Ana’s desktop at epoch 0.', checkpoint, 'ok'),
    vector('record-wrong-epoch-key', 'Ana’s update, opened with epoch 1’s key.', record, 'bad-seal', { content_text: TEXTS.epoch1 }),
    vector('record-changed-byte', 'Ana’s update with one sealed byte changed.', { signed: record.signed, sealed: changed }, 'bad-digest'),
    vector('record-resigned', 'Ana’s desktop’s sealed bytes in an envelope her laptop signed.', { signed: resigned, sealed: record.sealed }, 'bad-seal'),
    vector('record-removed-device', 'An update by Ana’s laptop, which Ana has removed.', byLaptop, 'removed', { removals: [removalOf('ana', 'ana-laptop')] }),
    vector('record-no-peer', 'An envelope with no peer.', { signed: noPeer, sealed: record.sealed }, 'malformed'),
    vector('record-other-room', 'Ana’s update, checked against a roster of Cai’s room.', record, WRONG_ROOM, { roster: { ...roster, room: keys.cai } }),
    vector('record-stranger', 'An update by Cai, who is no member.', byCai, 'not-member'),
    vector('record-viewer', 'An update by Bea, who can view.', byBea, 'not-editor'),
    vector('record-stale', 'Ana’s update at epoch 0, after epoch 1 started.', record, 'stale-epoch', { roster: { ...roster, epoch: 1 } }),
    vector('record-ahead', 'An update at epoch 1, while the roster is at epoch 0.', late, 'unknown-epoch', { content_text: TEXTS.epoch1 }),
  ]
}

function helloVectors(): HelloVector[] {
  const hello = makeRelayHello({ challenge: CHALLENGE, relay: RELAY }, beaLaptop.seed, beaLaptop.proof)
  const vector = (name: string, says: string, expect: 'ok' | HelloRefusal, over: Partial<HelloVector> = {}): HelloVector => ({
    name,
    says,
    hello,
    challenge: CHALLENGE,
    relay: RELAY,
    removals: [],
    expect,
    ...over,
  })
  return [
    vector('hello', 'Bea’s laptop answers the relay’s challenge.', 'ok', { person: keys.bea }),
    vector('hello-other-challenge', 'The hello, checked against another challenge.', 'bad-hello', {
      challenge: createHash('sha256').update('aleph test challenge 2', 'utf8').digest('hex'),
    }),
    vector('hello-other-relay', 'The hello, checked by another relay.', 'bad-hello', { relay: 'wss://other.example' }),
    vector('hello-removed', 'A hello by Bea’s laptop, which Bea has removed.', 'removed', { removals: [removalOf('bea', BEA_LAPTOP)] }),
    vector('hello-malformed', 'A hello whose challenge is short.', 'malformed', { hello: { ...hello, hello: { ...hello.hello, challenge: 'ab' } } }),
  ]
}

/** A document the node's key would sign, signed with `signerSeed` as it stands, for the cases a maker refuses to make. */
function ownerWrapSignedBy(signerSeed: Uint8Array, wrap: OwnerWrap, change: Partial<OwnerWrap>): OwnerWrap {
  const { sig: _sig, ...body } = { ...wrap, ...change }
  return { ...body, sig: signBytes(signerSeed, signingBytes('owner-wrap', body)) }
}

function ownerWrapVectors(): OwnerWrapVector[] {
  const fixed = (text: string) => ({ oneTime: oneTimeOf(text), nonce: nonceOf(text) })
  const forAna = makeOwnerWrapWith(seeds.bookshops, { to: keys.ana, kind: 'person', at: OPENED }, fixed('owner person'))
  const forLaptop = makeOwnerWrapWith(seeds.bookshops, { to: keys[ANA_LAPTOP], kind: 'device', at: GRANTED }, fixed('owner device'))
  const boxOf = (bytes: Uint8Array, text: string, info?: Uint8Array): string =>
    Buffer.from(wrapWith(keys.ana, bytes, oneTimeOf(text), nonceOf(text), info)).toString('base64')
  /** A wrap that passes its check, opened by `opener`. */
  const passes = (name: string, says: string, wrap: { subject: PublicKeyHex }, opener: string, opens: boolean): OwnerWrapVector => ({
    name,
    says,
    room: ROOM,
    wrap,
    opener,
    expect: 'ok',
    to: wrap.subject,
    opens,
  })
  /** A wrap its check refuses for `expect`, opened by Ana all the same. */
  const refused = (name: string, says: string, wrap: object, expect: OwnerWrapRefusal, room: PublicKeyHex = ROOM): OwnerWrapVector => ({
    name,
    says,
    room,
    wrap,
    opener: 'ana',
    expect,
    opens: true,
  })
  return [
    passes('owner-by-person', 'The node’s key for Ana, opened with Ana’s person key, as her recovery sheet gives it.', forAna, 'ana', true),
    passes('owner-by-device', 'The node’s key for Ana’s laptop, opened with the laptop’s key.', forLaptop, ANA_LAPTOP, true),
    passes('owner-by-member', 'The wrap for Ana, opened with Bea’s person key.', forAna, 'bea', false),
    passes('owner-by-member-device', 'The wrap for Ana, opened with Bea’s laptop’s key.', forAna, BEA_LAPTOP, false),
    passes('owner-by-other-device', 'The wrap for Ana’s laptop, opened with her desktop’s key.', forLaptop, ANA_DESKTOP, false),
    passes(
      'owner-other-seed',
      'A wrap the node’s key signed whose box holds another 32 bytes: it passes its check and gives no key.',
      ownerWrapSignedBy(seeds.bookshops, forAna, { box: boxOf(bytesOfText(TEXTS.epoch0), 'owner other', OWNER_WRAP_INFO) }),
      'ana',
      false,
    ),
    passes(
      'owner-content-box',
      'A wrap the node’s key signed whose box was made as a content key’s is, for aleph-wrap-v1: it gives no key.',
      ownerWrapSignedBy(seeds.bookshops, forAna, { box: boxOf(seeds.bookshops, 'owner content') }),
      'ana',
      false,
    ),
    refused('owner-other-room', 'The wrap for Ana, checked against Cai’s own key as a room.', forAna, WRONG_ROOM, keys.cai),
    refused('owner-by-device-signature', 'A wrap for Ana signed by her desktop.', ownerWrapSignedBy(seeds[ANA_DESKTOP], forAna, {}), BAD_SIGNATURE),
    refused('owner-malformed', 'A wrap whose kind is no kind.', { ...forAna, kind: 'member' }, 'malformed'),
  ]
}

/** The whole file, made from the seed texts and the texts above: the same every time. */
export function buildSharedNodeVectors(): SharedNodeVectors {
  return {
    v: 1,
    parties: parties(),
    texts: TEXTS,
    conversions: conversionVectors(),
    documents: documentVectors(),
    rosters: rosterVectors(),
    wraps: wrapVectors(),
    joins: joinVectors(),
    answers: answerVectors(),
    records: recordVectors(),
    hellos: helloVectors(),
    owner_wraps: ownerWrapVectors(),
    invitations: invitationVectors(),
  }
}

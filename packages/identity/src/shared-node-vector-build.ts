import { createHash } from 'node:crypto'
import {
  LINK_ANSWER_PURPOSE,
  LINK_JOIN_PURPOSE,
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
} from '@aleph/shared'
import { boxKeyOf, boxSeedOf, OWNER_WRAP_INFO, wrapWith } from './box.js'
import { signChange } from './change.js'
import { signBytes } from './keys.js'
import { invitationVectors, type InvitationVector } from './inbox-vector-build.js'
import { makeProfile, signProfile } from './profile.js'
import { sealChangeWith } from './sealed-change.js'
import { signingBytes } from './shapes.js'
import { joinProofOf, makeJoinAnswerWith, makeJoinRequestWith, makeMemberGrant, makeOwnerWrapWith, makeRelayHello } from './shared-node.js'
import { signAs } from './statements.js'
import { bytesOfText, keys, nonceOf, oneTimeOf, parties, removalOf, seeds, type PartyName } from './vector-parties.js'
import type { VectorParty } from './vector-check.js'
import {
  FIRST_TURN,
  TEXTS,
  hex,
  ROOM,
  NODE,
  OPENED_AT,
  GRANTED_AT,
  OPENED,
  GRANTED,
  INVITE,
  CHALLENGE,
  RELAY,
  UPDATE,
  PEER,
  BEA_LAPTOP,
  WRONG_ROOM,
  BAD_SIGNATURE,
  ANA_DESKTOP,
  ANA_LAPTOP,
  anaDesktop,
  anaLaptop,
  beaLaptop,
  caiLaptop,
  brokenStatement,
  invitation,
  type RosterVector,
  INSTANCE,
  AUDIENCE,
  roomDocuments,
  digestOfDoc,
  linkSeed,
  boxFor,
  linkDocuments,
  signedAsItStands,
  grantSignedBy,
  acceptBy,
  leaveNamingNothing,
  member,
  ANA_OWNS,
  rosterWith,
} from './room-vector-parts.js'
import { linkReleaseVectors, type LinkReleaseVector } from './link-release-vector-build.js'
import { linkReadingVectors, type LinkReadingVector } from './link-reading-vector-build.js'
import { type LinkVector, type LinkAnswerVector, linkVectors, linkAnswerVectors, rosterVectors } from './roster-vector-build.js'

// Makes the vectors of a shared node (docs/formats/shared-node.md), for the test that writes and
// holds packages/shared/fixtures/shared-node-vectors.json. It is exported from no index. The
// parties are N2's: Ana owns the shared node whose key is `bookshops`, Bea is a member and Cai
// a stranger. Every secret a case needs (a content key, an invitation's secret, a box's
// one-time key and a nonce) is the SHA-256 of a fixed text, so the file holds the texts and the
// same bytes come out at every run. Every name and text is invented.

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
  links: LinkVector[]
  link_answers: LinkAnswerVector[]
  link_releases: LinkReleaseVector[]
  link_readings: LinkReadingVector[]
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

type Ok = (name: string, says: string, doc: object, purpose: string, person: PublicKeyHex | null) => DocumentVector
type No = (name: string, says: string, doc: object, expect: ControlRefusal, removals?: DeviceRemoval[]) => DocumentVector

/** The documents of a private link, and the ways each is refused. */
function linkDocumentVectors(ok: Ok, no: No): DocumentVector[] {
  const { edits, live, caiJoins } = linkDocuments()
  const { join } = caiJoins
  return [
    ok('audience-link', 'The node’s key says whoever has link 1 may edit.', edits, AUDIENCE, null),
    ok('answer-live', 'The node’s key says link 1 opens the live node, with epoch 0’s key.', live, LINK_ANSWER_PURPOSE, null),
    ok('join-by-link', 'Cai’s laptop joins for Cai by link 1.', caiJoins, LINK_JOIN_PURPOSE, keys.cai),
    no('audience-no-turn', 'An audience with no turn.', signedAsItStands(seeds.bookshops, AUDIENCE, { seq: 9, audience: 'people', keeps: [] }), 'malformed'),
    no(
      'audience-after-itself',
      'An audience that comes after its own turn.',
      signedAsItStands(seeds.bookshops, AUDIENCE, { seq: 9, turn: 2, after: 2, audience: 'people', keeps: [] }),
      'malformed',
    ),
    no(
      'audience-link-of-people',
      'Only its people, with a link named.',
      signedAsItStands(seeds.bookshops, AUDIENCE, { seq: 9, ...FIRST_TURN, audience: 'people', link: edits.link }),
      'malformed',
    ),
    no(
      'audience-by-link',
      'An audience in the room’s name, signed by the link’s key.',
      signedAsItStands(linkSeed(1), AUDIENCE, { seq: 9, ...FIRST_TURN, audience: 'everyone', domain: INSTANCE }),
      BAD_SIGNATURE,
    ),
    no(
      'answer-by-link',
      'An answer in the room’s name, signed by the link’s key.',
      signedAsItStands(linkSeed(1), LINK_ANSWER_PURPOSE, { seq: 9, turn: 1, audience: digestOfDoc(edits), opens: 'nothing' }),
      BAD_SIGNATURE,
    ),
    no(
      'answer-two-kinds',
      'An answer that opens nothing and carries a box.',
      signedAsItStands(seeds.bookshops, LINK_ANSWER_PURPOSE, {
        seq: 9,
        turn: 1,
        audience: digestOfDoc(edits),
        opens: 'nothing',
        box: boxFor('live', TEXTS.epoch0),
      }),
      'malformed',
    ),
    no('join-link-alone', 'A join with the link’s signature in the place of the device’s too.', { ...caiJoins, sig: caiJoins.link_sig }, BAD_SIGNATURE),
    no(
      'join-for-another',
      'Bea’s laptop joins for Cai.',
      { ...caiJoins, sig: signAs(LINK_JOIN_PURPOSE, join, beaLaptop.seed), signer: beaLaptop.proof },
      'wrong-person',
    ),
    no('join-no-link', 'A join with no signature of the link’s.', { join, sig: caiJoins.sig, signer: caiJoins.signer }, 'malformed'),
  ]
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
      signedAsItStands(beaLaptop.seed, AUDIENCE, { seq: 9, ...FIRST_TURN, audience: 'everyone', domain: INSTANCE }),
      BAD_SIGNATURE,
    ),
    no(
      'audience-no-domain',
      'Everyone, with no instance named.',
      signedAsItStands(seeds.bookshops, AUDIENCE, { seq: 9, ...FIRST_TURN, audience: 'everyone' }),
      'malformed',
    ),
    no(
      'audience-people-on-a-domain',
      'Only its people, with an instance named.',
      signedAsItStands(seeds.bookshops, AUDIENCE, { seq: 9, ...FIRST_TURN, audience: 'people', domain: INSTANCE }),
      'malformed',
    ),
    ...linkDocumentVectors(ok, no),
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
    links: linkVectors(),
    link_answers: linkAnswerVectors(),
    link_releases: linkReleaseVectors(),
    link_readings: linkReadingVectors(),
    wraps: wrapVectors(),
    joins: joinVectors(),
    answers: answerVectors(),
    records: recordVectors(),
    hellos: helloVectors(),
    owner_wraps: ownerWrapVectors(),
    invitations: invitationVectors(),
  }
}

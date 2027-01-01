import { createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  EPOCH_PURPOSE,
  JOIN_ANSWER_PURPOSE,
  JOIN_REQUEST_PURPOSE,
  MEMBER_ACCEPT_PURPOSE,
  MEMBER_GRANT_PURPOSE,
  LINK_JOIN_PURPOSE,
  MEMBER_LEAVE_PURPOSE,
  MEMBER_REMOVAL_PURPOSE,
  NODE_AUDIENCE_PURPOSE,
  OWNER_WRAP_PURPOSE,
  RELAY_HELLO_PURPOSE,
  RELAY_PROTOCOLS,
  relayClientMessageProblems,
  ROOM_OPEN_PURPOSE,
  WRAP_PURPOSE,
  type ControlCheck,
  type ControlPurpose,
  type DeviceRemoval,
  type EpochDoc,
  type HelloCheck,
  type InviteLink,
  type JoinAnswer,
  type JoinAnswerCheck,
  type JoinAnswerReason,
  type JoinCheck,
  type JoinRequest,
  type JoinRequestBody,
  type KeyWrap,
  type KeyWrapBody,
  type MemberAccept,
  type MemberGrant,
  type MemberLeave,
  type MemberRemoval,
  type MemberRole,
  type NodeAudienceDoc,
  type NodeLink,
  type OwnerWrap,
  type OwnerWrapCheck,
  type PublicKeyHex,
  type RelayHello,
  type RoomOpen,
  type SignatureHex,
  type SignedProfile,
  type SignerProof,
} from '@aleph/shared'
import { NONCE_BYTES, openWith, openWrap, OWNER_WRAP_INFO, sealWith, wrapFor, wrapWith } from './box.js'
import { canonicalJson } from './canonical-json.js'
import { publicKeyOf, SEED_BYTES, signBytes } from './keys.js'
import { checkSignedProfile } from './profile.js'
import { bodyOf, isPublicKey, isRecord, PURPOSES, signingBytes, stampOf, verifiesUnder } from './shapes.js'
import { checkSigned, signAs } from './statements.js'

// A shared node's room (docs/formats/shared-node.md, D22 to D26 and D32): the documents its
// control log holds, which the node's key or a member's device signs, the request to join by
// an invitation, and a device's hello to a relay. Every check never throws, because each
// document arrives from anyone. Who the documents leave in the room is read in roster.ts, and
// the node's private link has its keys and documents in node-link.ts.

/** What N1's checks need of a reader: the device removals it knows. */
export interface Known {
  removals: readonly DeviceRemoval[]
}

const SECRET_HEX = /^[0-9a-f]{64}$/
const JOIN_PROOF_INFO = Buffer.from('aleph-join-proof-v1', 'utf8')
const JOIN_CARD_INFO = Buffer.from('aleph-join-card-v1', 'utf8')

// The documents the node's key signs.

/** A document the node's key signs: the fields given, its key as `issuer`, the time, and the key's signature of all of it. */
export function signedByNode<T extends { purpose: string }>(
  nodeSeed: Uint8Array,
  fields: T,
  at: number,
): T & { v: 1; issuer: PublicKeyHex; issued_at: string; sig: SignatureHex } {
  const body = { v: 1 as const, ...fields, issuer: publicKeyOf(nodeSeed), issued_at: stampOf(at) }
  return { ...body, sig: signBytes(nodeSeed, signingBytes(fields.purpose, body)) }
}

/** Throws unless `doc` passes `checkControl` for the room its node's key names, so a maker never hands out what a reader refuses. */
export function checked<T extends object>(maker: string, doc: T, room: PublicKeyHex, known: Known = { removals: [] }): T {
  const check = checkControl(doc, room, known)
  if (!check.ok) throw new Error(`${maker}: a reader would refuse the document (${check.reason}).`)
  return doc
}

/**
 * The room's first document (D22): the node's key opens the room it names, for the shared
 * node's block `node`, with `owner` as the person who shared it and holds its key (D23). It
 * is the node's key's statement number 0.
 */
export function makeRoomOpen(nodeSeed: Uint8Array, input: { owner: PublicKeyHex; node: string; at: number }): RoomOpen {
  const doc: RoomOpen = signedByNode(nodeSeed, { purpose: ROOM_OPEN_PURPOSE, seq: 0, subject: input.owner, node: input.node }, input.at)
  return checked('makeRoomOpen', doc, doc.issuer)
}

/**
 * The node's key makes `person` a member who may `role` (D24). `seq` is the number the node's
 * key gives the statement: above every number its signer knows for the room (`nextSeq`). `at`
 * says when, for people to read, and orders nothing. A grant that changes what a member may do
 * names the grant that stood for them in `changes`; one that adds someone carries none.
 */
export function makeMemberGrant(
  nodeSeed: Uint8Array,
  input: { person: PublicKeyHex; role: MemberRole; seq: number; at: number; changes?: number },
): MemberGrant {
  const fields = { purpose: MEMBER_GRANT_PURPOSE as typeof MEMBER_GRANT_PURPOSE, seq: input.seq, subject: input.person, role: input.role }
  const doc: MemberGrant = signedByNode(nodeSeed, input.changes === undefined ? fields : { ...fields, changes: input.changes }, input.at)
  return checked('makeMemberGrant', doc, doc.issuer)
}

/** The node's key takes `person`'s membership back (D24), as its statement number `seq`. */
export function makeMemberRemoval(nodeSeed: Uint8Array, input: { person: PublicKeyHex; seq: number; at: number }): MemberRemoval {
  const doc: MemberRemoval = signedByNode(nodeSeed, { purpose: MEMBER_REMOVAL_PURPOSE, seq: input.seq, subject: input.person }, input.at)
  return checked('makeMemberRemoval', doc, doc.issuer)
}

/** The node's key starts epoch `epoch`, from 1, with a new content key (D27), as its statement number `seq`. */
export function makeEpoch(nodeSeed: Uint8Array, input: { epoch: number; seq: number; at: number }): EpochDoc {
  const doc: EpochDoc = signedByNode(nodeSeed, { purpose: EPOCH_PURPOSE, seq: input.seq, epoch: input.epoch }, input.at)
  return checked('makeEpoch', doc, doc.issuer)
}

/** What an audience says: nobody beside the members, everyone on the instance at `domain`, or whoever has the link. */
export type AudienceInput = { audience: 'people' } | { audience: 'everyone'; domain: string } | { audience: 'link-view' | 'link-edit'; link: NodeLink }

/**
 * The node's key says, as its statement number `seq`, who can open the node beside its members (docs/plans/network.md,
 * rule 4). `turn` is above `after`, the turn of the audience that holds as this one is signed, 0 for none (`nextTurn`),
 * and `keeps` names the people who came by a link and stay, in any order.
 */
export function makeNodeAudience(
  nodeSeed: Uint8Array,
  input: { opens: AudienceInput; turn: number; after: number; keeps: readonly PublicKeyHex[]; seq: number; at: number },
): NodeAudienceDoc {
  const { opens, turn, after, seq, at } = input
  const keeps = [...new Set(input.keeps)].sort()
  const doc: NodeAudienceDoc = signedByNode(nodeSeed, { purpose: NODE_AUDIENCE_PURPOSE, seq, turn, after, keeps, ...opens }, at)
  return checked('makeNodeAudience', doc, doc.issuer)
}

// The documents a member's device signs.

/** The person who vouches for a signer's device. */
export const personOf = (signer: SignerProof): PublicKeyHex => signer.statement.issuer

/**
 * A member's device leaves `room` for its person, signed with the device's seed (D24). `grant`
 * is the number of the statement that makes the person a member as they leave, which the
 * roster gives (`RosterMember.seq`): the leave gives that membership up, and a grant with a
 * higher number makes them a member again.
 */
export function makeMemberLeave(input: { room: PublicKeyHex; grant: number; at: number }, deviceSeed: Uint8Array, signer: SignerProof): MemberLeave {
  const leave = { v: 1 as const, room: input.room, person: personOf(signer), grant: input.grant, left_at: stampOf(input.at) }
  return checked('makeMemberLeave', { leave, sig: signAs(MEMBER_LEAVE_PURPOSE, leave, deviceSeed), signer }, input.room)
}

/**
 * A member's device says its person took the node (docs/formats/shared-node.md, Accepting),
 * signed with the device's seed. `grant` is the number of the grant that holds for them, which
 * the roster gives (`RosterMember.seq`). The room's log keeps it, so the owner's every computer
 * reads the same answer.
 */
export function makeMemberAccept(input: { room: PublicKeyHex; grant: number; at: number }, deviceSeed: Uint8Array, signer: SignerProof): MemberAccept {
  const accept = { v: 1 as const, room: input.room, person: personOf(signer), grant: input.grant, accepted_at: stampOf(input.at) }
  return checked('makeMemberAccept', { accept, sig: signAs(MEMBER_ACCEPT_PURPOSE, accept, deviceSeed), signer }, input.room)
}

/** What a wrap says of the key it holds: for whom, and for which epoch of which room. */
export interface WrapInput {
  room: PublicKeyHex
  to: PublicKeyHex
  kind: 'person' | 'device'
  epoch: number
}

/** `makeWrap` with the box made already, for the vectors' fixed boxes. */
function wrapDocument(input: WrapInput, box: Uint8Array, deviceSeed: Uint8Array, signer: SignerProof): KeyWrap {
  const wrap: KeyWrapBody = { v: 1, room: input.room, to: input.to, kind: input.kind, epoch: input.epoch, box: Buffer.from(box).toString('base64') }
  return checked('makeWrap', { wrap, sig: signAs(WRAP_PURPOSE, wrap, deviceSeed), signer }, input.room)
}

/** `makeWrap` with the box's one-time secret and nonce given, for the vectors. Exported from no index. */
export function makeWrapWith(
  input: WrapInput & { epochKey: Uint8Array },
  deviceSeed: Uint8Array,
  signer: SignerProof,
  fixed: { oneTime: Uint8Array; nonce: Uint8Array },
): KeyWrap {
  return wrapDocument(input, wrapWith(input.to, input.epochKey, fixed.oneTime, fixed.nonce), deviceSeed, signer)
}

/**
 * The content key of `input.epoch` wrapped for the ed25519 key `input.to`, a person's or a
 * device's (D25), signed by the device that wraps it: the owner's, or any member's that holds
 * the key (D26).
 */
export function makeWrap(input: WrapInput & { epochKey: Uint8Array }, deviceSeed: Uint8Array, signer: SignerProof): KeyWrap {
  return wrapDocument(input, wrapFor(input.to, input.epochKey), deviceSeed, signer)
}

/** The content key a wrap holds, opened with the seed of the key it names as `to`, or null. Checks no signature: `checkControl` does. Never throws. */
export function openKeyWrap(wrap: unknown, seed: Uint8Array): Uint8Array | null {
  if (!isRecord(wrap) || !isRecord(wrap.wrap) || typeof wrap.wrap.box !== 'string') return null
  return openWrap(seed, new Uint8Array(Buffer.from(wrap.wrap.box, 'base64')))
}

// The check of a control document.

/** The control documents a member's device signs, by the member that holds each one's body: its purpose, and whether the body names the person it speaks for. */
const DEVICE_SIGNED = [
  { member: 'leave', purpose: MEMBER_LEAVE_PURPOSE, forPerson: true },
  { member: 'accept', purpose: MEMBER_ACCEPT_PURPOSE, forPerson: true },
  { member: 'join', purpose: LINK_JOIN_PURPOSE, forPerson: true },
  { member: 'wrap', purpose: WRAP_PURPOSE, forPerson: false },
] as const

/** The body a device signed in `doc`, with what kind of document it makes it, or null for what the node's key signs. */
function deviceSigned(doc: Record<string, unknown>): { body: Record<string, unknown>; purpose: ControlPurpose; forPerson: boolean } | null {
  for (const { member, purpose, forPerson } of DEVICE_SIGNED) {
    const body = doc[member]
    if (isRecord(body)) return { body, purpose, forPerson }
  }
  return null
}

/** The room a control document names: its `issuer` for what the node's key signs, its body's `room` for what a device signs. */
const roomNamed = (doc: Record<string, unknown>): unknown => deviceSigned(doc)?.body.room ?? doc.issuer

/** The device-signed check of a leave, an accept, a join by a link or a wrap, with the person of all but a wrap held to the signer's. */
function deviceControl(doc: Record<string, unknown>, { body, purpose, forPerson }: NonNullable<ReturnType<typeof deviceSigned>>, known: Known): ControlCheck {
  const signed = checkSigned({ purpose, body, sig: doc.sig as SignatureHex, signer: doc.signer as SignerProof }, known.removals)
  if (!signed.ok) return signed
  if (forPerson && body.person !== signed.person) return { ok: false, reason: 'wrong-person' }
  return { ok: true, purpose, person: signed.person, device: (doc.signer as SignerProof).device }
}

/**
 * Whether `doc` is one of `room`'s control documents, and who signed it. The checks run in this
 * order, and the first that fails gives the answer:
 * 1. its shape is a control document's, as the relay's format writes one (`malformed`);
 * 2. the room it names is `room` (`wrong-room`);
 * 3. for what the node's key signs (the open, a grant, a removal, an epoch, an audience, a link's
 *    answer), the signature of every field but `sig` verifies under `room` for the document's
 *    purpose (`bad-signature`);
 * 4. for a leave, an accept, a join by a link or a wrap, N1's `checkSigned` passes for the purpose
 *    `member-leave`, `member-accept`, `link-join` or `wrap`, with `known.removals`, and its reason
 *    comes back as it is; the `person` of all but a wrap is the person who vouches for the device
 *    (`wrong-person`).
 * Whether that person is a member is the roster's to say, and this check never asks. Nor does it
 * read a join's `link_sig`, which verifies under a key that only the room's audience names.
 */
export function checkControl(doc: unknown, room: PublicKeyHex, known: Known): ControlCheck {
  if (!isRecord(doc)) return { ok: false, reason: 'malformed' }
  const named = roomNamed(doc)
  const own = isPublicKey(named) ? named : room
  if (relayClientMessageProblems({ type: 'put-control', id: 0, room: own, control: doc }).length > 0) return { ok: false, reason: 'malformed' }
  if (named !== room) return { ok: false, reason: 'wrong-room' }
  const byDevice = deviceSigned(doc)
  if (byDevice !== null) return deviceControl(doc, byDevice, known)
  const purpose = doc.purpose as ControlPurpose
  if (!verifiesUnder(room, purpose, bodyOf(doc, 'sig'), doc.sig)) return { ok: false, reason: 'bad-signature' }
  return { ok: true, purpose, person: null, device: null }
}

// The request to join by an invitation.

/** What a request to join is made with and checked against: the room, the invitation's id and its secret, from the link (D32). */
export type Invitation = Pick<InviteLink, 'node' | 'invite' | 'secret'>

/**
 * The two keys an invitation's secret gives in its room: HKDF-SHA256 of the secret's 32 bytes,
 * salted with the room's 32 bytes, for `aleph-join-proof-v1` (the proof's HMAC) and for
 * `aleph-join-card-v1` (the card's seal). Null for a secret or a room out of form.
 */
function invitationKeys(link: Invitation): { proof: Uint8Array; card: Uint8Array } | null {
  if (typeof link.secret !== 'string' || !SECRET_HEX.test(link.secret) || !isPublicKey(link.node)) return null
  const secret = Buffer.from(link.secret, 'hex')
  const salt = Buffer.from(link.node, 'hex')
  const keys = {
    proof: new Uint8Array(hkdfSync('sha256', secret, salt, JOIN_PROOF_INFO, 32)),
    card: new Uint8Array(hkdfSync('sha256', secret, salt, JOIN_CARD_INFO, 32)),
  }
  secret.fill(0)
  return keys
}

/** The request's proof: the HMAC-SHA256, under the invitation's proof key, of the signing bytes of the body without `proof`, for `join-request-proof`. */
function proofOf(body: object, key: Uint8Array): string {
  return createHmac('sha256', key).update(signingBytes(PURPOSES.joinProof, body)).digest('hex')
}

/** The proof a request's body without `proof` takes under `link`'s secret, for the vectors' forged cases. Exported from no index. */
export function joinProofOf(unproved: object, link: Invitation): string {
  const keys = invitationKeys(link)
  if (keys === null) throw new Error('joinProofOf: an invitation is a room’s key and a secret of 64 lowercase hex characters.')
  return proofOf(unproved, keys.proof)
}

/** `makeJoinRequest` with the card's nonce given, for the vectors. Exported from no index. */
export function makeJoinRequestWith(
  input: { link: Invitation; card: SignedProfile; at: number },
  deviceSeed: Uint8Array,
  signer: SignerProof,
  nonce: Uint8Array,
): JoinRequest {
  const { link, card, at } = input
  const keys = invitationKeys(link)
  if (keys === null) throw new Error('makeJoinRequest: an invitation is a room’s key and a secret of 64 lowercase hex characters.')
  const person = personOf(signer)
  if (card.profile.author !== person) throw new Error('makeJoinRequest: the card is not the person’s who asks.')
  const sealedCard = Buffer.from(sealWith(keys.card, nonce, new TextEncoder().encode(canonicalJson(card)))).toString('base64')
  const unproved = { v: 1 as const, room: link.node, invite: link.invite, person, card: sealedCard, requested_at: stampOf(at) }
  const request: JoinRequestBody = { ...unproved, proof: proofOf(unproved, keys.proof) }
  const signed: JoinRequest = { request, sig: signAs(JOIN_REQUEST_PURPOSE, request, deviceSeed), signer }
  const check = checkJoinRequest(signed, link, { removals: [] })
  if (!check.ok) throw new Error(`makeJoinRequest: the owner would refuse the request (${check.reason}).`)
  return signed
}

/**
 * A request to join the room `input.link.node` by its invitation (D32), signed by the asking
 * person's device. Its `proof` is an HMAC that only the link's secret makes, and its `card` is
 * the person's signed profile card, as its canonical JSON, sealed with AES-256-GCM under a key
 * the secret gives, so the relay reads no name (D30). Throws when the card is not the person's.
 */
export function makeJoinRequest(input: { link: Invitation; card: SignedProfile; at: number }, deviceSeed: Uint8Array, signer: SignerProof): JoinRequest {
  return makeJoinRequestWith(input, deviceSeed, signer, new Uint8Array(randomBytes(NONCE_BYTES)))
}

/** Whether a written HMAC equals the expected one, compared in constant time. */
function sameHmac(written: unknown, expected: string): boolean {
  return typeof written === 'string' && SECRET_HEX.test(written) && timingSafeEqual(Buffer.from(written, 'hex'), Buffer.from(expected, 'hex'))
}

/** The card a request carries, opened and checked as the person's, or null. */
function cardOf(sealed: unknown, key: Uint8Array, person: PublicKeyHex, known: Known): SignedProfile | null {
  if (typeof sealed !== 'string') return null
  const bytes = openWith(key, new Uint8Array(Buffer.from(sealed, 'base64')))
  if (bytes === null) return null
  let card: unknown
  try {
    card = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    // why: bytes that are no JSON text hold no card, and the request arrives from anyone.
    return null
  }
  const check = checkSignedProfile(card, known)
  return check.ok && check.author === person ? (card as SignedProfile) : null
}

/**
 * Whether `value` is a request to join by the invitation `link`, and who asks. The owner's Aleph
 * runs it before it grants and wraps (D32). The checks run in this order, and the first that
 * fails gives the answer:
 * 1. its shape is a request's, as the relay's format writes one (`malformed`);
 * 2. its room is the link's node (`wrong-room`), and its invitation the link's (`wrong-invite`);
 * 3. N1's `checkSigned` passes for the purpose `join-request`, with `known.removals`, and its
 *    reason comes back as it is; `person` is the person who vouches for the device (`wrong-person`);
 * 4. its `proof` is the HMAC the link's secret makes (`bad-proof`);
 * 5. its `card` opens under the secret's key, and is a card of `person` that passes
 *    `checkSignedProfile` (`bad-card`).
 * Whether the invitation is used already or older than seven days (D33) is the owner's to know.
 */
export function checkJoinRequest(value: unknown, link: Invitation, known: Known): JoinCheck {
  if (!isRecord(value) || !isRecord(value.request)) return { ok: false, reason: 'malformed' }
  const request = value.request
  const own = isPublicKey(request.room) ? request.room : link.node
  if (relayClientMessageProblems({ type: 'knock', id: 0, room: own, request: value }).length > 0) return { ok: false, reason: 'malformed' }
  if (request.room !== link.node) return { ok: false, reason: 'wrong-room' }
  if (request.invite !== link.invite) return { ok: false, reason: 'wrong-invite' }
  const signed = checkSigned(
    { purpose: JOIN_REQUEST_PURPOSE, body: request, sig: value.sig as SignatureHex, signer: value.signer as SignerProof },
    known.removals,
  )
  if (!signed.ok) return signed
  if (request.person !== signed.person) return { ok: false, reason: 'wrong-person' }
  const keys = invitationKeys(link)
  if (keys === null || !sameHmac(request.proof, proofOf(bodyOf(request, 'proof'), keys.proof))) return { ok: false, reason: 'bad-proof' }
  const card = cardOf(request.card, keys.card, signed.person, known)
  if (card === null) return { ok: false, reason: 'bad-card' }
  return { ok: true, person: signed.person, device: (value.signer as SignerProof).device, card }
}

// The owner's answer to a request its invitation can't take.

/** What a join answer says: to whom (the person, and the device that asked, for whom the card is sealed), about which invitation, and why. */
export interface JoinAnswerInput {
  person: PublicKeyHex
  device: PublicKeyHex
  invite: string
  answer: JoinAnswerReason
  /** The owner's own card, or null when the owner has none. */
  card: SignedProfile | null
  at: number
}

/** `makeJoinAnswer` with the card's box made already. */
function joinAnswerDocument(nodeSeed: Uint8Array, input: JoinAnswerInput, box: Uint8Array | null): JoinAnswer {
  const fields = {
    purpose: JOIN_ANSWER_PURPOSE as typeof JOIN_ANSWER_PURPOSE,
    subject: input.person,
    invite: input.invite,
    answer: input.answer,
    ...(box === null ? {} : { card: Buffer.from(box).toString('base64') }),
  }
  const doc: JoinAnswer = signedByNode(nodeSeed, fields, input.at)
  const check = checkJoinAnswer(doc, doc.issuer)
  if (!check.ok) throw new Error(`makeJoinAnswer: a reader would refuse the answer (${check.reason}).`)
  return doc
}

const cardBytes = (card: SignedProfile): Uint8Array => new TextEncoder().encode(canonicalJson(card))

/** `makeJoinAnswer` with the box's one-time secret and nonce given, for the vectors. Exported from no index. */
export function makeJoinAnswerWith(nodeSeed: Uint8Array, input: JoinAnswerInput, fixed: { oneTime: Uint8Array; nonce: Uint8Array }): JoinAnswer {
  const box = input.card === null ? null : wrapWith(input.device, cardBytes(input.card), fixed.oneTime, fixed.nonce)
  return joinAnswerDocument(nodeSeed, input, box)
}

/**
 * The owner's answer to a request to join that its invitation can't take, signed by the node's
 * key: the invitation answered someone else or was cancelled (`used`), or its seven days had
 * passed (`ended`). The owner's card rides in it as its canonical JSON in a sealed box for the
 * device that asked, as a wrap holds a key (D25), so only that device reads the name.
 */
export function makeJoinAnswer(nodeSeed: Uint8Array, input: JoinAnswerInput): JoinAnswer {
  return joinAnswerDocument(nodeSeed, input, input.card === null ? null : wrapFor(input.device, cardBytes(input.card)))
}

/**
 * Whether `value` is the node's answer to a request to join `room`, and whom it answers. The
 * checks run in this order, and the first that fails gives the answer: its shape, as the relay's
 * format writes one (`malformed`); its issuer is `room` (`wrong-room`); the signature of every
 * field but `sig` verifies under `room` for `join-answer` (`bad-signature`). Never throws.
 */
export function checkJoinAnswer(value: unknown, room: PublicKeyHex): JoinAnswerCheck {
  if (!isRecord(value)) return { ok: false, reason: 'malformed' }
  const own = isPublicKey(value.issuer) ? value.issuer : room
  if (relayClientMessageProblems({ type: 'turn-away', id: 0, room: own, answer: value }).length > 0) return { ok: false, reason: 'malformed' }
  if (value.issuer !== room) return { ok: false, reason: 'wrong-room' }
  if (!verifiesUnder(room, JOIN_ANSWER_PURPOSE, bodyOf(value, 'sig'), value.sig)) return { ok: false, reason: 'bad-signature' }
  return { ok: true, person: value.subject as PublicKeyHex, invite: value.invite as string, answer: value.answer as JoinAnswerReason }
}

/**
 * The owner's card a join answer carries, opened with the seed of the device it was sealed for,
 * when it passes `checkSignedProfile`; null for an answer with none, a box for another key, or a
 * card that doesn't check. Checks not the answer's signature: `checkJoinAnswer` does. Never throws.
 */
export function joinAnswerCard(answer: unknown, deviceSeed: Uint8Array): SignedProfile | null {
  if (!isRecord(answer) || typeof answer.card !== 'string') return null
  const bytes = openWrap(deviceSeed, new Uint8Array(Buffer.from(answer.card, 'base64')))
  if (bytes === null) return null
  let card: unknown
  try {
    card = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    // why: bytes that are no JSON text hold no card, and the answer arrives through the relay.
    return null
  }
  return checkSignedProfile(card, { removals: [] }).ok ? (card as SignedProfile) : null
}

// The node's key for its owner.

/** Whom an owner wrap is for: the owner's person key, or the key of one of the owner's computers. */
export interface OwnerWrapInput {
  to: PublicKeyHex
  kind: 'person' | 'device'
  at: number
}

/** `makeOwnerWrap` with the box made already. */
function ownerWrapDocument(nodeSeed: Uint8Array, input: OwnerWrapInput, box: Uint8Array): OwnerWrap {
  const fields = { purpose: OWNER_WRAP_PURPOSE as typeof OWNER_WRAP_PURPOSE, subject: input.to, kind: input.kind, box: Buffer.from(box).toString('base64') }
  const doc: OwnerWrap = signedByNode(nodeSeed, fields, input.at)
  const check = checkOwnerWrap(doc, doc.issuer)
  if (!check.ok) throw new Error(`makeOwnerWrap: a reader would refuse the wrap (${check.reason}).`)
  return doc
}

/** `makeOwnerWrap` with the box's one-time secret and nonce given, for the vectors. Exported from no index. */
export function makeOwnerWrapWith(nodeSeed: Uint8Array, input: OwnerWrapInput, fixed: { oneTime: Uint8Array; nonce: Uint8Array }): OwnerWrap {
  return ownerWrapDocument(nodeSeed, input, wrapWith(input.to, nodeSeed, fixed.oneTime, fixed.nonce, OWNER_WRAP_INFO))
}

/**
 * The node's own key wrapped for its owner (D23), signed by that key: its seed in a sealed box
 * for the ed25519 key `input.to`, the owner's person key or the key of one of the owner's
 * computers. The box is a wrap's (D25) under a key derived for `aleph-owner-wrap-v1`, so it
 * never opens as a content key's wrap, nor a content key's as it. Only a computer that holds
 * the node's key makes one, and only the seed of `input.to` opens it.
 */
export function makeOwnerWrap(nodeSeed: Uint8Array, input: OwnerWrapInput): OwnerWrap {
  return ownerWrapDocument(nodeSeed, input, wrapFor(input.to, nodeSeed, OWNER_WRAP_INFO))
}

/**
 * Whether `value` is an owner wrap of `room`, and whom it is for. The checks run in this order,
 * and the first that fails gives the answer: its shape, as the relay's format writes one
 * (`malformed`); its issuer is `room` (`wrong-room`); the signature of every field but `sig`
 * verifies under `room` for `owner-wrap` (`bad-signature`). Never throws.
 */
export function checkOwnerWrap(value: unknown, room: PublicKeyHex): OwnerWrapCheck {
  if (!isRecord(value)) return { ok: false, reason: 'malformed' }
  const own = isPublicKey(value.issuer) ? value.issuer : room
  if (relayClientMessageProblems({ type: 'put-owner-wrap', id: 0, room: own, wrap: value }).length > 0) return { ok: false, reason: 'malformed' }
  if (value.issuer !== room) return { ok: false, reason: 'wrong-room' }
  if (!verifiesUnder(room, OWNER_WRAP_PURPOSE, bodyOf(value, 'sig'), value.sig)) return { ok: false, reason: 'bad-signature' }
  return { ok: true, to: value.subject as PublicKeyHex, kind: value.kind as 'person' | 'device' }
}

/**
 * The seed of `room`'s key that an owner wrap holds, opened with the seed of the key it names
 * as `subject`, for the caller to wipe; null when the box doesn't open with that seed, or when
 * what it holds is not the seed of `room`'s key. That last check is what makes the answer the
 * node's key whoever wrote the wrap, so it needs no signature: `checkOwnerWrap` checks that.
 * Never throws.
 */
export function openOwnerWrap(wrap: unknown, seed: Uint8Array, room: PublicKeyHex): Uint8Array | null {
  if (!isRecord(wrap) || typeof wrap.box !== 'string') return null
  const opened = openWrap(seed, new Uint8Array(Buffer.from(wrap.box, 'base64')), OWNER_WRAP_INFO)
  if (opened === null) return null
  if (opened.length === SEED_BYTES && publicKeyOf(opened) === room) return opened
  opened.fill(0)
  return null
}

// A device's hello to a relay.

/** A device's hello to the relay at `relay`, which signs the relay's `challenge` under `relay-hello`. */
export function makeRelayHello(input: { challenge: string; relay: string }, deviceSeed: Uint8Array, signer: SignerProof): RelayHello {
  const hello = { v: 1 as const, challenge: input.challenge, relay: input.relay }
  const signed: RelayHello = { hello, sig: signAs(RELAY_HELLO_PURPOSE, hello, deviceSeed), signer }
  const check = checkRelayHello(signed, input, { removals: [] })
  if (!check.ok) throw new Error(`makeRelayHello: the relay would refuse the hello (${check.reason}).`)
  return signed
}

/**
 * Whether `value` is a hello to this relay for this connection, and whose device sent it. The
 * checks run in this order: its shape (`malformed`), its challenge and its relay's address the
 * ones `expected` names (`bad-hello`), then N1's `checkSigned` for the purpose `relay-hello`,
 * with `known.removals`, whose reason comes back as it is.
 */
export function checkRelayHello(value: unknown, expected: { challenge: string; relay: string }, known: Known): HelloCheck {
  if (!isRecord(value) || relayClientMessageProblems({ type: 'hello', protocol: RELAY_PROTOCOLS.newest, hello: value }).length > 0)
    return { ok: false, reason: 'malformed' }
  const hello = value.hello as Record<string, unknown>
  if (hello.challenge !== expected.challenge || hello.relay !== expected.relay) return { ok: false, reason: 'bad-hello' }
  const signed = checkSigned({ purpose: RELAY_HELLO_PURPOSE, body: hello, sig: value.sig as SignatureHex, signer: value.signer as SignerProof }, known.removals)
  if (!signed.ok) return signed
  return { ok: true, person: signed.person, device: (value.signer as SignerProof).device }
}

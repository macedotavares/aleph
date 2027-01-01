// The relay's rules (docs/plans/shared-node.md, D38 and D39): who may open a room, who may
// follow it, who may put a control document or a record, and what a stranger may send. The
// relay checks who may write with `@aleph/identity` and never decides what is true: every
// member checks every record again (D29). Each rule answers what it stored, or a refusal
// with its code and one sentence for a developer. What a write makes due (a knock or an answer
// kept past an invitation's life, a knock a grant or an answer settles, the records a
// checkpoint covers) goes in that write's transaction, so no timer owns work.

import { canonicalJson, checkControl, checkJoinAnswer, checkOwnerWrap, checkRecord, checkSigned, rosterOf } from '@aleph/identity'
import {
  JOIN_REQUEST_PURPOSE,
  stampOf,
  type ControlPurpose,
  type DeviceRemoval,
  type JoinAnswer,
  type JoinRequest,
  type OwnerWrap,
  type PublicKeyHex,
  type RecordRefusal,
  type RelayErrorCode,
  type Roster,
  type SignedChange,
  type SignerProof,
} from '@aleph/shared'
import type { RelayConfig } from './config.js'
import type { RelayStore, RoomRow } from './store.js'

/** What an instance the relay is attached to tells it: who holds a name there, and the removals of a person's devices it keeps. */
export interface RelayInstance {
  holdsName: (person: PublicKeyHex) => boolean
  removalsOf: (person: PublicKeyHex) => readonly DeviceRemoval[]
}

/** What every rule reads: the store, the operator's settings, the time, and an instance when there is one. */
export interface RoomContext {
  store: RelayStore
  config: RelayConfig
  clock: () => number
  instance?: RelayInstance
  /** Each room's roster at its last control document, worked out again when a document is added. Nothing a restart loses. */
  rosters: Map<PublicKeyHex, { controls: number; roster: Roster | null }>
}

export interface Refusal {
  ok: false
  code: RelayErrorCode
  message: string
}
export type Ruled<T> = ({ ok: true } & T) | Refusal

/** The connection a message came on, by its hello. */
export interface Caller {
  person: PublicKeyHex
  device: PublicKeyHex
}

/** How long a knock waits before it lapses: an invitation's seven days (D33). */
const KNOCK_LIFE_MS = 7 * 24 * 60 * 60 * 1000

/** The code of most refusals of who may do what. */
const NOT_ALLOWED = 'not-allowed'
/** The code of a document whose signature or grant fails. */
const BAD_DOCUMENT = 'bad-document'

const refuse = (code: RelayErrorCode, message: string): Refusal => ({ ok: false, code, message })
const bytesOf = (value: unknown): Uint8Array => new TextEncoder().encode(canonicalJson(value))
const parse = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes))
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
/** The person who vouches for a device-signed document's signer, when it has one. */
const signerPerson = (doc: unknown): unknown =>
  isRecord(doc) && isRecord(doc['signer']) && isRecord(doc['signer']['statement']) ? doc['signer']['statement']['issuer'] : undefined

/** The removals the relay knows for `persons`: an instance's, none when it runs alone. */
export function removalsFor(ctx: RoomContext, persons: Iterable<unknown>): DeviceRemoval[] {
  const { instance } = ctx
  if (instance === undefined) return []
  const keys = new Set([...persons].filter((person): person is PublicKeyHex => typeof person === 'string'))
  return [...keys].flatMap((person) => [...instance.removalsOf(person)])
}

function roomOf(ctx: RoomContext, room: PublicKeyHex): Ruled<{ row: RoomRow }> {
  const row = ctx.store.room(room)
  return row === undefined ? refuse('unknown-room', 'No room of that name is open on this relay.') : { ok: true, row }
}

/** The room's roster after all its control documents, from the cache while no document has been added. */
export function rosterNow(ctx: RoomContext, row: RoomRow): Roster | null {
  const held = ctx.rosters.get(row.room)
  if (held?.controls === row.controls) return held.roster
  const docs = ctx.store.controls(row.room, 0).map((control) => parse(control.document))
  const roster = rosterOf(row.room, docs, { removals: removalsFor(ctx, docs.map(signerPerson)) })
  ctx.rosters.set(row.room, { controls: row.controls, roster })
  return roster
}

const isMember = (roster: Roster | null, person: PublicKeyHex): boolean => roster?.members.some((member) => member.person === person) === true

/**
 * Opens `room` with its first document (D22): a room open the room's key signed, naming the
 * caller's person as its owner, who may open rooms here (`open`, `ALEPH_RELAY_KEYS`, or a name
 * on the instance), and who holds fewer rooms than the limit.
 */
export function openRoom(ctx: RoomContext, caller: Caller, room: PublicKeyHex, doc: unknown): Ruled<{ n: number }> {
  const check = checkControl(doc, room, { removals: [] })
  if (!check.ok || check.purpose !== 'room-open') return refuse(BAD_DOCUMENT, 'The room’s first document must be an open its key signed.')
  const owner = (doc as { subject: PublicKeyHex; node: string }).subject
  if (owner !== caller.person) return refuse(NOT_ALLOWED, 'A room is opened by a device of the person it names as its owner.')
  const { config, instance, store } = ctx
  if (config.open !== 'open' && !config.keys.includes(owner) && instance?.holdsName(owner) !== true) {
    return refuse(NOT_ALLOWED, 'This relay opens rooms only for the keys its operator lists.')
  }
  if (store.room(room) !== undefined) return refuse('room-exists', 'A room of that name is open already.')
  if (store.roomsOf(owner) >= config.limits.rooms) return refuse('too-many-rooms', `One owner opens at most ${config.limits.rooms} rooms here.`)
  const at = stampOf(ctx.clock())
  const n = store.transaction(() => {
    store.addRoom(room, owner, (doc as { node: string }).node, at)
    return store.putControl(room, bytesOf(doc), at)
  })
  return { ok: true, n }
}

/** Whether the caller may follow `room`: a device whose person is on the roster, the owner among them. */
export function mayFollow(ctx: RoomContext, caller: Caller, room: PublicKeyHex): Ruled<{ row: RoomRow; roster: Roster }> {
  const found = roomOf(ctx, room)
  if (!found.ok) return found
  const roster = rosterNow(ctx, found.row)
  if (roster === null || !isMember(roster, caller.person)) return refuse(NOT_ALLOWED, 'Only the devices of the room’s members follow it.')
  return { ok: true, row: found.row, roster }
}

/** `room` when its owner named `person` a member and still counts them one, and null for any other room, their own among them. */
export function roomGranted(ctx: RoomContext, person: PublicKeyHex, room: PublicKeyHex): RoomRow | null {
  const row = ctx.store.room(room)
  return row !== undefined && row.owner !== person && isMember(rosterNow(ctx, row), person) ? row : null
}

/** Every room whose owner named `person` a member, which a device of theirs hears of after its welcome. */
export const roomsGranted = (ctx: RoomContext, person: PublicKeyHex): RoomRow[] =>
  ctx.store.roomsWrappedFor(person).flatMap((room) => roomGranted(ctx, person, room) ?? [])

/** Who may put a control document that passed its check: the owner for what the room's key signs, a member for their own leave, accept or wrap. */
function mayPutControl(caller: Caller, row: RoomRow, roster: Roster | null, check: { purpose: ControlPurpose; person: PublicKeyHex | null }): Refusal | null {
  if (check.purpose === 'room-open') return refuse(BAD_DOCUMENT, 'A room is opened once.')
  if (check.person === null) return caller.person === row.owner ? null : refuse(NOT_ALLOWED, 'Only the owner’s devices put what the room’s key signs.')
  if (check.person !== caller.person) return refuse(NOT_ALLOWED, 'A device puts only the leaves, accepts and wraps its own person signed.')
  return isMember(roster, check.person) ? null : refuse(NOT_ALLOWED, 'Only a member leaves a room, accepts it or wraps its key.')
}

/** What a stored wrap adds for the question who lacks one. */
function wrapNoteOf(doc: unknown): { epoch: number; recipient: PublicKeyHex; kind: 'person' | 'device' } | undefined {
  const wrap = isRecord(doc) && isRecord(doc['wrap']) ? doc['wrap'] : undefined
  return wrap === undefined ? undefined : { epoch: wrap['epoch'] as number, recipient: wrap['to'] as PublicKeyHex, kind: wrap['kind'] as 'person' | 'device' }
}

/** Where a control document stands in its room's log, and whether it stood there before this put. */
interface PutControl {
  n: number
  records: number
  purpose: ControlPurpose
  again: boolean
}

/**
 * Adds a control document to `room`'s log: a grant, a removal, an epoch, a leave, an accept or
 * a wrap that passes its check (D24 to D27), put by whom `mayPutControl` allows. A grant to someone
 * new is held to the room's members, and every document to the room's bytes. An epoch is the
 * one after the room's own. A grant answers the person's knock in the same write. A document the log holds already,
 * sent again by a device whose line dropped before the answer, is answered with its own number and stored once (`again`).
 */
export function putControl(ctx: RoomContext, caller: Caller, room: PublicKeyHex, doc: unknown): Ruled<PutControl> {
  const found = roomOf(ctx, room)
  if (!found.ok) return found
  const { row } = found
  const check = checkControl(doc, room, { removals: removalsFor(ctx, [signerPerson(doc)]) })
  if (!check.ok)
    return check.reason === 'malformed' || check.reason === 'wrong-room'
      ? refuse('malformed', 'The document is no control document of this room.')
      : refuse(BAD_DOCUMENT, `The document's check refused it (${check.reason}).`)
  const roster = rosterNow(ctx, row)
  const refused = mayPutControl(caller, row, roster, check)
  if (refused !== null) return refused
  const bytes = bytesOf(doc)
  const held = ctx.store.controlHeld(room, bytes)
  if (held !== undefined) return { ok: true, n: held.n, records: held.records, purpose: check.purpose, again: true }
  const { limits } = ctx.config
  const subject = (doc as { subject?: PublicKeyHex }).subject
  if (check.purpose === 'member-grant' && subject !== undefined && !isMember(roster, subject) && (roster?.members.length ?? 0) >= limits.members) {
    return refuse('too-many-members', `A room has at most ${limits.members} members here.`)
  }
  // An epoch follows the room's own, one at a time: of two of the owner's computers that start one at the same moment, the first holds.
  if (check.purpose === 'epoch' && (doc as { epoch: number }).epoch !== (roster?.epoch ?? 0) + 1) {
    return refuse('stale-epoch', 'An epoch document starts the epoch after the room’s own.')
  }
  if (row.bytes + bytes.length > limits.room) return refuse('room-full', `A room holds at most ${limits.room} bytes here.`)
  const { store } = ctx
  const n = store.transaction(() => {
    if (check.purpose === 'member-grant' && subject !== undefined) store.dropKnock(room, subject)
    return store.putControl(room, bytes, stampOf(ctx.clock()), wrapNoteOf(doc))
  })
  return { ok: true, n, records: row.records, purpose: check.purpose, again: false }
}

/** The relay's code for a record's refusal: a member's own reasons under the relay's names (`types/relay.ts`). */
function recordCode(reason: RecordRefusal): RelayErrorCode {
  if (reason === 'not-member') return NOT_ALLOWED
  // A record for another room than the message names fails the message's shape first; `bad-seal` is a member's, who opens the bytes.
  if (reason === 'wrong-room' || reason === 'bad-seal') return 'malformed'
  return reason
}

/** What a record's message carries, its shape already checked. */
export interface PutRecord {
  room: PublicKeyHex
  envelope: SignedChange
  bytes: string
  covers?: number
}

/** Refuses a checkpoint whose `covers` reaches past the room's records or behind its checkpoint, which would lose what lies between. */
function coversRefusal(ctx: RoomContext, row: RoomRow, covers: number): Refusal | null {
  const held = ctx.store.checkpoint(row.room)?.covers ?? 0
  return covers > row.records || covers < held ? refuse('bad-covers', `A checkpoint here covers from record ${held} to record ${row.records}.`) : null
}

/**
 * Adds a record to `room` (D20, D28): signed by the caller's device, of at most the limit for
 * its kind, whose author has `edit` at the roster's epoch (`checkRecord`). A checkpoint drops
 * the records it covers and the checkpoint before it, in the same write.
 */
export function putRecord(ctx: RoomContext, caller: Caller, put: PutRecord): Ruled<{ n: number }> {
  const found = roomOf(ctx, put.room)
  if (!found.ok) return found
  const { row } = found
  const { limits } = ctx.config
  const sealed = new Uint8Array(Buffer.from(put.bytes, 'base64'))
  const checkpoint = put.envelope.change.kind === 'checkpoint'
  if (checkpoint && sealed.length > limits.checkpoint) return refuse('checkpoint-too-large', `A checkpoint holds at most ${limits.checkpoint} bytes here.`)
  if (!checkpoint && sealed.length > limits.record) return refuse('record-too-large', `A record holds at most ${limits.record} bytes here.`)
  if (put.envelope.signer.device !== caller.device) return refuse(NOT_ALLOWED, 'A device puts only the records it signed.')
  const roster = rosterNow(ctx, row)
  if (roster === null) return refuse('internal', 'The room’s control log has no roster.')
  const check = checkRecord(put.envelope, sealed, { removals: removalsFor(ctx, [caller.person]), roster })
  if (!check.ok) return refuse(recordCode(check.reason), `The record's check refused it (${check.reason}).`)
  const covers = put.covers ?? 0
  const badCovers = checkpoint ? coversRefusal(ctx, row, covers) : null
  if (badCovers !== null) return badCovers
  const envelope = bytesOf(put.envelope)
  const { store } = ctx
  const freed = checkpoint ? store.bytesFreedBy(row.room, covers) : 0
  if (row.bytes - freed + envelope.length + sealed.length > limits.room) return refuse('room-full', `A room holds at most ${limits.room} bytes here.`)
  const record = { author: check.author, device: check.device, epoch: check.epoch, envelope, sealed }
  const at = stampOf(ctx.clock())
  const n = store.transaction(() => (checkpoint ? store.putCheckpoint(row.room, record, covers, at) : store.putRecord(row.room, record, at)))
  return { ok: true, n }
}

/** The owner's answer kept for `person` in `room`, while it is younger than an invitation's life. */
export function answerFor(ctx: RoomContext, room: PublicKeyHex, person: PublicKeyHex): { invite: string; answer: JoinAnswer } | undefined {
  const held = ctx.store.answerFor(room, person)
  if (held === undefined || held.received_at < stampOf(ctx.clock() - KNOCK_LIFE_MS)) return undefined
  return { invite: held.invite, answer: parse(held.answer) as JoinAnswer }
}

/**
 * Keeps a request to join `room` (D32) for its owner's devices: at most the knock's limit in
 * bytes, signed by a device of the caller's person under `join-request`, and at most the
 * room's limit waiting. A person has one knock waiting: a new one replaces theirs, so a
 * request made with a fresh invitation, after one cancelled or expired, reaches the owner at
 * once, and the owner's devices hear only the newest. Its proof and card are the owner's to
 * check. A request that names the invitation the owner has turned this person away from
 * already is answered with that answer and not kept, so it needs no owner's device running;
 * one that names another invitation drops the answer. A knock or an answer kept past an
 * invitation's seven days lapses in the write of the next.
 */
export function knock(ctx: RoomContext, caller: Caller, room: PublicKeyHex, request: JoinRequest): Ruled<{ n: number; answer?: JoinAnswer }> {
  const found = roomOf(ctx, room)
  if (!found.ok) return found
  const { limits } = ctx.config
  const bytes = bytesOf(request)
  if (bytes.length > limits.knock) return refuse('knock-too-large', `A request to join holds at most ${limits.knock} bytes here.`)
  const proof: SignerProof = request.signer
  const signed = checkSigned({ purpose: JOIN_REQUEST_PURPOSE, body: request.request, sig: request.sig, signer: proof }, removalsFor(ctx, [caller.person]))
  if (!signed.ok || signed.person !== request.request.person) return refuse(BAD_DOCUMENT, 'The request’s signature or its person fails.')
  if (signed.person !== caller.person || proof.device !== caller.device) return refuse(NOT_ALLOWED, 'A device sends only the requests it signed.')
  const { store } = ctx
  const now = ctx.clock()
  return store.transaction((): Ruled<{ n: number; answer?: JoinAnswer }> => {
    store.expireKnocks(room, stampOf(now - KNOCK_LIFE_MS))
    store.expireAnswers(room, stampOf(now - KNOCK_LIFE_MS))
    const answered = answerFor(ctx, room, caller.person)
    if (answered?.invite === request.request.invite) return { ok: true, n: 0, answer: answered.answer }
    store.dropAnswer(room, caller.person)
    store.dropKnock(room, caller.person)
    if (store.knocks(room).length >= limits.knocks) return refuse('too-many-knocks', `At most ${limits.knocks} requests to join wait for a room here.`)
    return { ok: true, n: store.putKnock(room, caller.person, bytes, stampOf(now)) }
  })
}

/**
 * Keeps the owner's answer to a request to join `room` that its invitation can't take, in the
 * place of the person's knock: put by a device of the room's owner, signed by the room's key
 * (`checkJoinAnswer`), at most the knock's limit in bytes, and answering the knock that waits
 * from its person with the invitation it names. The answer is kept for that person alone, who
 * hears it now and whenever they knock with that invitation or follow the room again.
 */
export function turnAway(ctx: RoomContext, caller: Caller, room: PublicKeyHex, answer: JoinAnswer): Ruled<{ n: number; person: PublicKeyHex }> {
  const found = roomOf(ctx, room)
  if (!found.ok) return found
  if (caller.person !== found.row.owner) return refuse(NOT_ALLOWED, 'Only the owner’s devices answer a request to join.')
  const check = checkJoinAnswer(answer, room)
  if (!check.ok)
    return check.reason === 'bad-signature'
      ? refuse(BAD_DOCUMENT, 'The answer’s signature fails.')
      : refuse('malformed', 'The answer is no answer of this room.')
  const bytes = bytesOf(answer)
  const { limits } = ctx.config
  if (bytes.length > limits.knock) return refuse('knock-too-large', `An answer holds at most ${limits.knock} bytes here.`)
  const { store } = ctx
  const now = ctx.clock()
  return store.transaction((): Ruled<{ n: number; person: PublicKeyHex }> => {
    store.expireKnocks(room, stampOf(now - KNOCK_LIFE_MS))
    store.expireAnswers(room, stampOf(now - KNOCK_LIFE_MS))
    const waiting = store.knocks(room).find((held) => held.person === check.person)
    const named = waiting === undefined ? undefined : (parse(waiting.request) as JoinRequest).request.invite
    if (waiting === undefined || named !== check.invite) return refuse('no-knock', 'No request from that person waits with that invitation.')
    store.dropKnock(room, check.person)
    store.putAnswer(room, check.person, check.invite, bytes, stampOf(now))
    return { ok: true, n: waiting.n, person: check.person }
  })
}

/**
 * Keeps the node's key wrapped for its owner (D23) beside `room`'s control log: put by a device
 * of the room's owner, signed by the room's key (`checkOwnerWrap`), and, when it is for a
 * person, for the room's owner and nobody else. The room holds one for each key a wrap is for,
 * a later one in place of the earlier, and their bytes count toward the room's. The relay can't
 * open one, and hands them to the owner's devices alone (`ownerWrapsFor`).
 */
export function putOwnerWrap(ctx: RoomContext, caller: Caller, room: PublicKeyHex, wrap: OwnerWrap): Ruled<{ n: number }> {
  const found = roomOf(ctx, room)
  if (!found.ok) return found
  if (caller.person !== found.row.owner) return refuse(NOT_ALLOWED, 'Only the owner’s devices put the node’s key for its owner.')
  const check = checkOwnerWrap(wrap, room)
  if (!check.ok)
    return check.reason === 'bad-signature'
      ? refuse(BAD_DOCUMENT, 'The owner wrap’s signature fails.')
      : refuse('malformed', 'The owner wrap is no owner wrap of this room.')
  if (check.kind === 'person' && check.to !== found.row.owner) return refuse(BAD_DOCUMENT, 'An owner wrap for a person is for the room’s owner.')
  const bytes = bytesOf(wrap)
  const { store } = ctx
  return store.transaction((): Ruled<{ n: number }> => {
    const row = store.room(room)
    const grows = bytes.length - store.ownerWrapBytes(room, check.to)
    if (row !== undefined && row.bytes + grows > ctx.config.limits.room)
      return refuse('room-full', `A room holds at most ${ctx.config.limits.room} bytes here.`)
    store.putOwnerWrap(room, check.to, check.kind, bytes, stampOf(ctx.clock()))
    // An owner wrap has no place in a log, so its `ack` numbers nothing.
    return { ok: true, n: 0 }
  })
}

/** The owner wraps `room` holds, for a device of its owner; none for anyone else, a member included. */
export function ownerWrapsFor(ctx: RoomContext, caller: Caller, room: PublicKeyHex): OwnerWrap[] {
  if (ctx.store.room(room)?.owner !== caller.person) return []
  return ctx.store.ownerWraps(room).map((document) => parse(document) as OwnerWrap)
}

/** The documents of the room's control log after `from`, as stored. */
export const controlsAfter = (ctx: RoomContext, room: PublicKeyHex, from: number) =>
  ctx.store.controls(room, from).map((control) => ({ n: control.n, records: control.records, control: parse(control.document) }))

/**
 * The documents after `from` that began and ended `person`'s time in `room`, in the log's order: each grant and each
 * removal the room's key signed about them, and each leave of their own. A device refused at its follow is handed
 * them, so it acts on what was signed and never on the relay's refusal alone (SN4 step 3), and it can tell which of
 * its stays in the room ended, which names the copy it keeps (docs/plans/kept-copy.md). Each was sent to that person
 * when it was stored, and a grant names only them and their role. Someone the room never named is handed none.
 */
export const endingsFor = (ctx: RoomContext, room: PublicKeyHex, person: PublicKeyHex, from: number) =>
  controlsAfter(ctx, room, from).filter(({ control }) => {
    if (!isRecord(control)) return false
    if (control['purpose'] === 'member-removal' || control['purpose'] === 'member-grant') return control['subject'] === person
    return isRecord(control['leave']) && control['leave']['person'] === person
  })

/** A stored record as it travels: its envelope, and its sealed bytes as base64. */
export const recordOut = (record: { envelope: Uint8Array; sealed: Uint8Array }) => ({
  envelope: parse(record.envelope) as SignedChange,
  bytes: Buffer.from(record.sealed).toString('base64'),
})

/** The room's waiting knocks, as their requests. */
export const knocksOf = (ctx: RoomContext, room: PublicKeyHex) =>
  ctx.store.knocks(room).map((held) => ({ n: held.n, request: parse(held.request) as JoinRequest }))

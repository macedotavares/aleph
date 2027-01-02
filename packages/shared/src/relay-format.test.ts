import { describe, expect, it } from 'vitest'
import { relayClientMessageProblems, relayServerMessageProblems } from './relay-format.js'
import type { RelayClientMessage, RelayServerMessage } from './types/relay.js'
import type {
  EpochDoc,
  JoinAnswer,
  JoinRequest,
  KeyWrap,
  MemberAccept,
  MemberGrant,
  MemberLeave,
  MemberRemoval,
  NodeAudienceDoc,
  OwnerWrap,
  RoomOpen,
} from './types/shared-node.js'
import type { DeviceStatement } from './types/identity.js'
import type { SignedChange } from './types/published.js'

// Ana shares her trip plan with Bea. Every key and signature is invented: these are shapes, and nothing here verifies.
const ROOM = 'a1'.repeat(32)
const ANA = 'a2'.repeat(32)
const BEA = 'b1'.repeat(32)
const BEA_LAPTOP = 'b2'.repeat(32)
const SIG = 'f0'.repeat(64)
const AT = '2026-12-25T10:00:00Z'
const BYTES = 'AAECAw=='
const STATEMENT: DeviceStatement = { v: 1, purpose: 'device', issuer: BEA, subject: BEA_LAPTOP, issued_at: AT, sig: SIG }
const SIGNER = { device: BEA_LAPTOP, statement: STATEMENT }

const OPEN: RoomOpen = { v: 1, purpose: 'room-open', issuer: ROOM, seq: 0, subject: ANA, node: '33333333-3333-4333-8333-333333333333', issued_at: AT, sig: SIG }
const GRANT: MemberGrant = { v: 1, purpose: 'member-grant', issuer: ROOM, seq: 1, subject: BEA, role: 'edit', issued_at: AT, sig: SIG }
const REMOVAL: MemberRemoval = { v: 1, purpose: 'member-removal', issuer: ROOM, seq: 2, subject: BEA, issued_at: AT, sig: SIG }
const EPOCH: EpochDoc = { v: 1, purpose: 'epoch', issuer: ROOM, seq: 3, epoch: 1, issued_at: AT, sig: SIG }
const LEAVE: MemberLeave = { leave: { v: 1, room: ROOM, person: BEA, grant: 1, left_at: AT }, sig: SIG, signer: SIGNER }
const ACCEPT: MemberAccept = { accept: { v: 1, room: ROOM, person: BEA, grant: 1, accepted_at: AT }, sig: SIG, signer: SIGNER }
const AUDIENCE: NodeAudienceDoc = {
  v: 1,
  purpose: 'node-audience',
  issuer: ROOM,
  seq: 4,
  turn: 2,
  after: 1,
  audience: 'everyone',
  keeps: [],
  domain: 'aleph.example',
  issued_at: AT,
  sig: SIG,
}
const WRAP: KeyWrap = { wrap: { v: 1, room: ROOM, to: BEA_LAPTOP, kind: 'device', epoch: 0, box: BYTES }, sig: SIG, signer: SIGNER }
const REQUEST: JoinRequest = {
  request: { v: 1, room: ROOM, invite: 'c1'.repeat(16), person: BEA, proof: 'c2'.repeat(32), card: BYTES, requested_at: AT },
  sig: SIG,
  signer: SIGNER,
}
const ANSWER: JoinAnswer = {
  v: 1,
  purpose: 'join-answer',
  issuer: ROOM,
  subject: BEA,
  invite: 'c1'.repeat(16),
  answer: 'used',
  card: BYTES,
  issued_at: AT,
  sig: SIG,
}
/** A box of 92 bytes, as an owner wrap holds one. */
const OWNER_BOX = Buffer.alloc(92, 7).toString('base64')
const OWNER_WRAP: OwnerWrap = { v: 1, purpose: 'owner-wrap', issuer: ROOM, subject: BEA_LAPTOP, kind: 'device', box: OWNER_BOX, issued_at: AT, sig: SIG }
const UPDATE: SignedChange = {
  change: { v: 1, room: ROOM, author: BEA, digest: 'd1'.repeat(32), epoch: 0, kind: 'update', peer: '12345678901234567890' },
  sig: SIG,
  signer: SIGNER,
}
const CHECKPOINT: SignedChange = { ...UPDATE, change: { ...UPDATE.change, kind: 'checkpoint' } }
const READING: SignedChange = { ...UPDATE, change: { v: 1, room: ROOM, author: BEA, digest: 'd1'.repeat(32), epoch: 0, kind: 'reading' } }

/** `value` with the member at `path` set to `to`, or taken out when `to` is undefined. */
function changed(value: object, path: string, to: unknown): unknown {
  const copy = structuredClone(value) as Record<string, unknown>
  const names = path.split('.')
  let at = copy
  for (const name of names.slice(0, -1)) at = at[name] as Record<string, unknown>
  const last = names.at(-1) ?? ''
  if (to === undefined) Reflect.deleteProperty(at, last)
  else at[last] = to
  return copy
}

/** A mark a relay drew. */
const MARK = 'a7'.repeat(16)

const C = {
  hello: {
    type: 'hello',
    protocol: 1,
    hello: { hello: { v: 1, challenge: 'e1'.repeat(32), relay: 'wss://relay.example/v1/relay' }, sig: SIG, signer: SIGNER },
  },
  open: { type: 'open', id: 1, room: ROOM, control: OPEN },
  follow: { type: 'follow', room: ROOM, control: 3, record: 0, marks: { control: MARK, record: null } },
  putBack: { type: 'put-back', id: 9, room: ROOM, controls: [OPEN] },
  grant: { type: 'put-control', id: 2, room: ROOM, control: GRANT },
  removal: { type: 'put-control', id: 3, room: ROOM, control: REMOVAL },
  epoch: { type: 'put-control', id: 4, room: ROOM, control: EPOCH, wraps: [{ ...WRAP, wrap: { ...WRAP.wrap, epoch: EPOCH.epoch } }] },
  audience: { type: 'put-control', id: 4, room: ROOM, control: AUDIENCE },
  leave: { type: 'put-control', id: 5, room: ROOM, control: LEAVE },
  accept: { type: 'put-control', id: 5, room: ROOM, control: ACCEPT },
  wrap: { type: 'put-control', id: 6, room: ROOM, control: WRAP },
  update: { type: 'put-record', id: 7, room: ROOM, envelope: UPDATE, bytes: BYTES },
  checkpoint: { type: 'put-record', id: 8, room: ROOM, envelope: CHECKPOINT, bytes: BYTES, covers: 41, covers_mark: MARK },
  reading: { type: 'put-reading', id: 8, room: ROOM, envelope: READING, bytes: BYTES },
  presence: { type: 'presence', room: ROOM, epoch: 0, bytes: BYTES },
  knock: { type: 'knock', id: 9, room: ROOM, request: REQUEST },
  turnAway: { type: 'turn-away', id: 10, room: ROOM, answer: ANSWER },
  ownerWrap: { type: 'put-owner-wrap', id: 11, room: ROOM, wrap: OWNER_WRAP },
  ping: { type: 'ping' },
  part: { type: 'part', n: 0, of: 2, data: '{"type":' },
} satisfies Record<string, RelayClientMessage>

const CLIENT: Array<[string, RelayClientMessage]> = [
  ['hello', C.hello],
  ['open', C.open],
  ['follow', C.follow],
  ['put-back', C.putBack],
  ['put-control with a grant', C.grant],
  ['put-control with a grant that changes a role', { type: 'put-control', id: 2, room: ROOM, control: { ...GRANT, seq: 3, changes: 1 } }],
  ['put-control with a removal', C.removal],
  ['put-control with an epoch', C.epoch],
  ['put-control with a leave', C.leave],
  ['put-control with an accept', C.accept],
  ['put-control with a wrap', C.wrap],
  ['put-record with an update', C.update],
  ['put-record with a checkpoint', C.checkpoint],
  ['put-reading', C.reading],
  ['presence', C.presence],
  ['knock', C.knock],
  ['turn-away', C.turnAway],
  ['put-owner-wrap', C.ownerWrap],
  ['ping', C.ping],
  ['part', C.part],
]

const S = {
  challenge: { type: 'challenge', protocol: { oldest: 1, newest: 2 }, challenge: 'e1'.repeat(32) },
  welcome: {
    type: 'welcome',
    person: BEA,
    device: BEA_LAPTOP,
    limits: { record: 1 << 20, checkpoint: 16 << 20, room: 64 << 20, members: 64, joined: 500, knocks: 16, knock: 4096, rooms: 100 },
  },
  control: { type: 'control', room: ROOM, n: 1, mark: MARK, records: 0, control: OPEN },
  caughtUp: { type: 'caught-up', room: ROOM, control: { n: 1, mark: MARK }, record: { n: 0, mark: null } },
  wentBack: { type: 'went-back', room: ROOM },
  record: { type: 'record', room: ROOM, n: 12, mark: MARK, envelope: UPDATE, bytes: BYTES },
  checkpoint: { type: 'record', room: ROOM, n: 13, mark: MARK, envelope: CHECKPOINT, bytes: BYTES, covers: 12 },
  ack: { type: 'ack', id: 7, room: ROOM, n: 12, mark: MARK },
  presence: { type: 'presence', room: ROOM, device: BEA_LAPTOP, epoch: 0, bytes: BYTES },
  knock: { type: 'knock', room: ROOM, n: 1, request: REQUEST },
  needsWrap: { type: 'needs-wrap', room: ROOM, epoch: 0, devices: [STATEMENT] },
  turnedAway: { type: 'turned-away', room: ROOM, answer: { ...ANSWER, answer: 'ended' } },
  ownerWrap: { type: 'owner-wrap', room: ROOM, wrap: { ...OWNER_WRAP, subject: BEA, kind: 'person' } },
  granted: { type: 'granted', room: ROOM, node: OPEN.node, owner: BEA },
  roomError: { type: 'error', code: 'not-editor', message: 'Bea can view this room.', id: 7, room: ROOM },
  error: { type: 'error', code: 'no-hello', message: 'Say hello first.' },
  pong: { type: 'pong' },
  part: { type: 'part', n: 1, of: 2, data: '"record"}' },
  partAck: { type: 'part-ack', n: 0 },
} satisfies Record<string, RelayServerMessage>

const SERVER: Array<[string, RelayServerMessage]> = [
  ['challenge', S.challenge],
  ['welcome', S.welcome],
  ['control', S.control],
  ['caught-up', S.caughtUp],
  ['went-back', S.wentBack],
  ['record', S.record],
  ['a checkpoint record', S.checkpoint],
  ['ack', S.ack],
  ['presence', S.presence],
  ['knock', S.knock],
  ['needs-wrap', S.needsWrap],
  ['turned-away', S.turnedAway],
  ['owner-wrap', S.ownerWrap],
  ['granted', S.granted],
  ['error about a room', S.roomError],
  ['error about the connection', S.error],
  ['pong', S.pong],
  ['part', S.part],
  ['part-ack', S.partAck],
]

describe('the shape of a relay message', () => {
  it.each([
    [{ ...GRANT, seq: 3, changes: 3 }, "control.changes is not below the grant's own seq"],
    [{ ...GRANT, seq: 3, changes: 4 }, "control.changes is not below the grant's own seq"],
    [{ ...GRANT, seq: 3, changes: -1 }, `control.changes is not an integer from 0 to ${String(Number.MAX_SAFE_INTEGER)}`],
    [{ ...GRANT, seq: 3, changes: 1.5 }, `control.changes is not an integer from 0 to ${String(Number.MAX_SAFE_INTEGER)}`],
  ])('refuses a grant whose `changes` is no grant numbered before it: %o', (control, problem) => {
    expect(relayClientMessageProblems({ type: 'put-control', id: 2, room: ROOM, control })).toEqual([problem])
  })

  it.each(CLIENT)('passes a member’s %s', (_name, message) => {
    expect(relayClientMessageProblems(message)).toEqual([])
  })

  it.each(SERVER)('passes a relay’s %s', (_name, message) => {
    expect(relayServerMessageProblems(message)).toEqual([])
  })

  it('take an epoch with the wraps of its key, and wraps with nothing else', () => {
    const none = 'wraps is not a list of the wraps of the epoch’s key'
    expect(relayClientMessageProblems({ ...C.epoch, wraps: undefined })).toEqual([none])
    expect(relayClientMessageProblems({ ...C.epoch, wraps: [] })).toEqual([none])
    expect(relayClientMessageProblems({ ...C.epoch, wraps: [WRAP] })).toEqual(['wraps[0] is no wrap of the epoch’s key'])
    expect(relayClientMessageProblems({ ...C.grant, wraps: [WRAP] })).toEqual(['wraps is given for a document that is no epoch'])
  })

  it('never takes a reading copy for a record, nor a record for a copy', () => {
    expect(relayClientMessageProblems({ ...C.update, envelope: READING })).toEqual([
      'envelope.change.kind is not one of update, checkpoint',
      'envelope.change.peer is not a 64-bit number in decimal',
    ])
    expect(relayClientMessageProblems({ ...C.reading, envelope: UPDATE })).toEqual([
      'envelope.change.kind is not one of reading',
      'envelope.change.peer is given for a reading copy',
    ])
    expect(relayClientMessageProblems({ ...C.reading, bytes: 'not base64!' })).toHaveLength(1)
  })

  it('never takes a join answer for a control document, nor a control document for an answer', () => {
    expect(relayClientMessageProblems({ type: 'put-control', id: 2, room: ROOM, control: ANSWER })).toEqual([
      'control.purpose is not one of room-open, member-grant, member-removal, epoch, node-audience, link-answer',
    ])
    expect(relayClientMessageProblems({ type: 'turn-away', id: 2, room: ROOM, answer: GRANT })).toEqual(['answer.purpose is not one of join-answer'])
    expect(relayClientMessageProblems(changed(C.turnAway, 'answer.answer', 'maybe'))).toEqual(['answer.answer is not one of used, ended'])
    expect(relayClientMessageProblems(changed(C.turnAway, 'answer.issuer', BEA))).toEqual(["answer.issuer names another room than the message's"])
  })

  it('never takes an owner wrap for a control document or an answer, and holds its box to 92 bytes', () => {
    expect(relayClientMessageProblems({ type: 'put-control', id: 2, room: ROOM, control: OWNER_WRAP })).toEqual([
      'control.purpose is not one of room-open, member-grant, member-removal, epoch, node-audience, link-answer',
    ])
    expect(relayClientMessageProblems({ type: 'turn-away', id: 2, room: ROOM, answer: OWNER_WRAP })).toEqual(['answer.purpose is not one of join-answer'])
    expect(relayClientMessageProblems({ type: 'put-owner-wrap', id: 2, room: ROOM, wrap: GRANT })).toEqual(['wrap.purpose is not one of owner-wrap'])
    expect(relayClientMessageProblems(changed(C.ownerWrap, 'wrap.kind', 'member'))).toEqual(['wrap.kind is not one of person, device'])
    expect(relayClientMessageProblems(changed(C.ownerWrap, 'wrap.box', BYTES))).toEqual(['wrap.box is not a box of 92 bytes'])
    expect(relayClientMessageProblems(changed(C.ownerWrap, 'wrap.issuer', BEA))).toEqual(["wrap.issuer names another room than the message's"])
    expect(relayServerMessageProblems(changed(S.ownerWrap, 'wrap.subject', 'bea'))).toEqual(['wrap.subject is not 64 lowercase hex characters'])
  })

  it('lets a field it does not know through, at every level', () => {
    const message = { type: 'put-control', id: 2, room: ROOM, later: 1, control: { ...LEAVE, later: 'x', leave: { ...LEAVE.leave, later: true } } }
    expect(relayClientMessageProblems(message)).toEqual([])
  })

  it('refuses what is no message, or a message of a type the side does not send', () => {
    expect(relayClientMessageProblems('hello')).toEqual(['the message is not an object'])
    expect(relayClientMessageProblems({ type: 'welcome' })[0]).toMatch(/^type is not one of hello, open, follow/)
    expect(relayServerMessageProblems({ type: 'put-record' })[0]).toMatch(/^type is not one of challenge, welcome/)
    expect(relayServerMessageProblems({})[0]).toMatch(/^type is not one of/)
  })

  it.each<[string, RelayClientMessage, string, unknown, string]>([
    ['a room that is no key', C.follow, 'room', 'trip-plan', 'room is not 64 lowercase hex characters'],
    ['a count below zero', C.follow, 'record', -1, 'record is not an integer from 0 to 9007199254740991'],
    ['a count that is no integer', C.presence, 'epoch', 0.5, 'epoch is not an integer from 0 to 9007199254740991'],
    ['an id that is text', C.open, 'id', '1', 'id is not an integer from 0 to 9007199254740991'],
    ['an open with a grant', C.open, 'control', GRANT, 'control is not a room-open document'],
    ['an open of another room', C.open, 'control.issuer', ANA, "control.issuer names another room than the message's"],
    ['an open with no node', C.open, 'control.node', undefined, "control.node is not a block's id"],
    [
      'a control document of another purpose',
      C.grant,
      'control.purpose',
      'publish-grant',
      'control.purpose is not one of room-open, member-grant, member-removal, epoch, node-audience, link-answer',
    ],
    [
      'an audience of no name this version knows',
      C.audience,
      'control.audience',
      'friends',
      'control.audience is not one of people, link-view, link-edit, everyone',
    ],
    ['everyone with no instance', C.audience, 'control.domain', undefined, "control.domain is not an instance's domain"],
    ['an instance with its people alone', C.audience, 'control.audience', 'people', 'control.domain is given where no public page stands'],
    ['a grant of another role', C.grant, 'control.role', 'owner', 'control.role is not one of edit, view'],
    ['a grant with no time', C.grant, 'control.issued_at', 'today', 'control.issued_at is not a time such as 2026-12-23T10:15:00Z'],
    ['a grant with a short signature', C.grant, 'control.sig', 'f0', 'control.sig is not 128 lowercase hex characters'],
    ['a removal of no one', C.removal, 'control.subject', undefined, 'control.subject is not 64 lowercase hex characters'],
    ['an epoch of 0', C.epoch, 'control.epoch', 0, "control.epoch is 0, which the room's open starts"],
    ['an open numbered 1', C.open, 'control.seq', 1, "control.seq is not 0, the number of a room's open"],
    ['an open with no number', C.open, 'control.seq', undefined, "control.seq is not 0, the number of a room's open"],
    ['a grant with no number', C.grant, 'control.seq', undefined, 'control.seq is not an integer from 0 to 9007199254740991'],
    ['a grant numbered 0', C.grant, 'control.seq', 0, "control.seq is 0, which is the room's open"],
    ['a removal whose number is text', C.removal, 'control.seq', '2', 'control.seq is not an integer from 0 to 9007199254740991'],
    ['an epoch numbered past what a number holds', C.epoch, 'control.seq', 2 ** 53, 'control.seq is not an integer from 0 to 9007199254740991'],
    ['a leave that names no grant', C.leave, 'control.leave.grant', undefined, 'control.leave.grant is not an integer from 0 to 9007199254740991'],
    ['an accept that names no grant', C.accept, 'control.accept.grant', undefined, 'control.accept.grant is not an integer from 0 to 9007199254740991'],
    ['an accept of another room', C.accept, 'control.accept.room', ANA, "control.accept.room names another room than the message's"],
    ['an accept for no one', C.accept, 'control.accept.person', 'bea', 'control.accept.person is not 64 lowercase hex characters'],
    ['an accept with no time', C.accept, 'control.accept.accepted_at', undefined, 'control.accept.accepted_at is not a time such as 2026-12-23T10:15:00Z'],
    ['an accept with no proof', C.accept, 'control.signer', undefined, 'control.signer is not an object'],
    ['a leave of another room', C.leave, 'control.leave.room', ANA, "control.leave.room names another room than the message's"],
    ['a leave with no proof', C.leave, 'control.signer', undefined, 'control.signer is not an object'],
    ['a leave of another version', C.leave, 'control.leave.v', 2, 'control.leave.v is not 1'],
    ['a wrap of another kind', C.wrap, 'control.wrap.kind', 'phone', 'control.wrap.kind is not one of person, device'],
    ['a wrap whose box is no base64', C.wrap, 'control.wrap.box', 'not base64!', 'control.wrap.box is not base64 with its padding'],
    ['a record with no envelope', C.update, 'envelope', undefined, 'envelope is not an object'],
    ['a record whose envelope has a bad signature', C.update, 'envelope.sig', 'f0', 'envelope.sig is not 128 lowercase hex characters'],
    ['a record for another room', C.update, 'envelope.change.room', ANA, "envelope.change.room names another room than the message's"],
    ['a record with no epoch', C.update, 'envelope.change.epoch', undefined, 'envelope.change.epoch is not an integer from 0 to 9007199254740991'],
    ['a record of another kind', C.update, 'envelope.change.kind', 'snapshot', 'envelope.change.kind is not one of update, checkpoint'],
    ['a peer past 64 bits', C.update, 'envelope.change.peer', '18446744073709551616', 'envelope.change.peer is not a 64-bit number in decimal'],
    ['a peer as a number', C.update, 'envelope.change.peer', 12, 'envelope.change.peer is not a 64-bit number in decimal'],
    ['an update that says what it covers', C.update, 'covers', 3, 'covers is given for a record that is no checkpoint'],
    ['a checkpoint that says nothing of what it covers', C.checkpoint, 'covers', undefined, 'covers is not an integer from 0 to 9007199254740991'],
    ['an update with the mark of what it covers', C.update, 'covers_mark', null, 'covers_mark is given for a record that is no checkpoint'],
    ['a checkpoint with no mark of what it covers', C.checkpoint, 'covers_mark', undefined, 'covers_mark is not 32 lowercase hex characters'],
    ['bytes that are no base64', C.update, 'bytes', 'AAE', 'bytes is not base64 with its padding'],
    ['a knock with an id too short', C.knock, 'request.request.invite', 'c1', 'request.request.invite is not 32 lowercase hex characters'],
    ['a knock with no card', C.knock, 'request.request.card', undefined, 'request.request.card is not base64 with its padding'],
    ['a knock for another room', C.knock, 'request.request.room', ANA, "request.request.room names another room than the message's"],
    [
      'a hello to a relay the app would not reach',
      C.hello,
      'hello.hello.relay',
      'ws://relay.example',
      "hello.hello.relay is not a relay's address the app connects to",
    ],
    [
      'a hello whose statement has no issuer',
      C.hello,
      'hello.signer.statement.issuer',
      'bea',
      'hello.signer.statement.issuer is not 64 lowercase hex characters',
    ],
    ['a follow with no marks', C.follow, 'marks', undefined, 'marks is not an object'],
    ['a mark too short', C.follow, 'marks.record', 'a7', 'marks.record is not 32 lowercase hex characters'],
    ['a put-back of nothing', C.putBack, 'controls', [], 'controls is not a list of 1 to 200'],
    ['a put-back of too many', C.putBack, 'controls', new Array(201).fill(OPEN), 'controls is not a list of 1 to 200'],
    ['a put-back from another room', C.putBack, 'controls', [OPEN, { ...GRANT, issuer: ANA }], "controls[1].issuer names another room than the message's"],
    ['a part past its count', C.part, 'n', 2, 'n is not below of'],
    ['a part with no text', C.part, 'data', undefined, 'data is not a string'],
  ])('names %s', (_name, message, path, to, sentence) => {
    expect(relayClientMessageProblems(changed(message, path, to))).toContain(sentence)
  })

  it.each<[string, RelayServerMessage, string, unknown, string]>([
    ['a challenge that names no versions', S.challenge, 'protocol', undefined, 'protocol is not an object'],
    ['versions the wrong way round', S.challenge, 'protocol', { oldest: 3, newest: 2 }, 'protocol.oldest is above protocol.newest'],
    ['a challenge too short', S.challenge, 'challenge', 'e1', 'challenge is not 64 lowercase hex characters'],
    ['a welcome with a limit missing', S.welcome, 'limits.knock', undefined, 'limits.knock is not an integer from 0 to 9007199254740991'],
    ['a welcome with no limits', S.welcome, 'limits', undefined, 'limits is not an object'],
    ['a control document with no number', S.control, 'n', undefined, 'n is not an integer from 0 to 9007199254740991'],
    ['a control document with no count of records', S.control, 'records', undefined, 'records is not an integer from 0 to 9007199254740991'],
    ['a control document with no mark', S.control, 'mark', undefined, 'mark is not 32 lowercase hex characters'],
    ['a record with no mark', S.record, 'mark', null, 'mark is not 32 lowercase hex characters'],
    ['an answer with no mark', S.ack, 'mark', undefined, 'mark is not 32 lowercase hex characters'],
    ['caught-up that says no last record', S.caughtUp, 'record', undefined, 'record is not an object'],
    ['caught-up with a mark for nothing', S.caughtUp, 'record.mark', 'a7'.repeat(16), 'record.mark is given where nothing is stored'],
    ['caught-up with no mark for a number', S.caughtUp, 'control.mark', null, 'control.mark is not 32 lowercase hex characters'],
    ['caught-up that names no room', S.caughtUp, 'room', undefined, 'room is not 64 lowercase hex characters'],
    ['presence from no device', S.presence, 'device', undefined, 'device is not 64 lowercase hex characters'],
    ['needs-wrap with no list', S.needsWrap, 'devices', 'all', 'devices is not a list'],
    [
      'needs-wrap with a statement out of shape',
      S.needsWrap,
      'devices',
      [{ ...STATEMENT, issuer: 'bea' }],
      'devices[0].issuer is not 64 lowercase hex characters',
    ],
    ['granted with a node that is no block', S.granted, 'node', 'trip plan', "node is not a block's id"],
    ['granted from no owner', S.granted, 'owner', undefined, 'owner is not 64 lowercase hex characters'],
    ['an error with a code that is no word', S.roomError, 'code', 'Not Editor', 'code is not a lowercase word of at most 32 characters'],
    ['an error with no message', S.roomError, 'message', undefined, 'message is not a string'],
    ['an error about a room that is no key', S.roomError, 'room', 'trip-plan', 'room is not 64 lowercase hex characters'],
  ])('names %s', (_name, message, path, to, sentence) => {
    expect(relayServerMessageProblems(changed(message, path, to))).toContain(sentence)
  })

  it('reads a checkpoint of 16 MiB, and base64 in fours alone', () => {
    const large = 'A'.repeat(Math.ceil((16 * 1024 * 1024) / 3) * 4)
    expect(relayClientMessageProblems(changed(C.checkpoint, 'bytes', large))).toEqual([])
    for (const good of ['', 'AAAA', 'AA==', 'AAA=', 'AAAAAA==']) expect(relayClientMessageProblems(changed(C.update, 'bytes', good))).toEqual([])
    for (const bad of ['AA', 'AAA', 'A===', '====', 'AA=A', 'AA==AAAA'])
      expect(relayClientMessageProblems(changed(C.update, 'bytes', bad))).toEqual(['bytes is not base64 with its padding'])
  })

  it('names a member a reader would lose, and text that is not well formed', () => {
    const proto = JSON.parse(`{"type":"follow","room":"${ROOM}","control":0,"record":0,"__proto__":{}}`) as unknown
    expect(relayClientMessageProblems(proto)).toContain('the message holds a member named __proto__, which a reader would lose')
    expect(relayClientMessageProblems({ type: 'presence', room: ROOM, epoch: 0, bytes: BYTES, note: '\ud800' })).toContain('note is not well-formed text')
  })

  it('says each sentence once', () => {
    const problems = relayClientMessageProblems(changed(C.presence, 'epoch', -1))
    expect(problems.filter((p) => p.startsWith('epoch '))).toEqual(['epoch is not an integer from 0 to 9007199254740991'])
  })
})

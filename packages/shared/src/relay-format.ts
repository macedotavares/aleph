// The shape of what a member's Aleph and a relay say to each other
// (`types/relay.ts`, docs/plans/shared-node.md): every message and the room's
// documents inside it, checked with no key, by hand as `published-format.ts`
// checks a block, so the package's main entry imports no Zod. Each function
// answers a sentence for every rule a value breaks, naming the field, and an
// empty list when it is well formed. Whose a signature is, and whether a grant
// stands, are `@aleph/identity`'s to check, and the relay's and every
// member's to ask. A field this version does not know is let through, since a
// signature covers it and a later version may mean something by it. The walk
// over numbers and text covers the whole message, so one that passes has a
// canonical form.

import { DOMAIN } from './instance-format.js'
import { signedChangeProblems } from './published-format.js'
import { isRelayUrl } from './shared-node-link.js'
import { deepProblems, HEX_64, ID, isObj, matches, proofProblems, SIGNATURE, statementShapeProblems, WORD, type Obj } from './signed-shape.js'
import { timeOf } from './stamp.js'
import { LINK_OPENS, NODE_AUDIENCES } from './types/shared-node.js'
import { PUT_BACK_MOST } from './types/relay.js'

/**
 * Standard base64 with its padding, as bytes travel (and as Swift's `JSONEncoder` writes `Data`):
 * these characters, in a length of fours (`bytes`). No group is repeated, since a group repeated
 * over a checkpoint's megabytes overflows the stack.
 */
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/
/** A Loro peer id: a 64-bit number, in decimal. */
const PEER = /^(?:0|[1-9][0-9]{0,19})$/
const PEER_MAX = 2n ** 64n - 1n
const INVITE_ID = /^[0-9a-f]{32}$/

type Out = string[]
/** What one message, or one document's body, is held to, its fields named after `at`. */
type Rules = (value: Obj, at: string, out: Out) => void

const field = (at: string, name: string): string => (at === '' ? name : `${at}.${name}`)

function key(value: unknown, at: string, out: Out): void {
  if (!matches(value, HEX_64)) out.push(`${at} is not 64 lowercase hex characters`)
}
function count(value: unknown, at: string, out: Out): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) out.push(`${at} is not an integer from 0 to ${Number.MAX_SAFE_INTEGER}`)
}
/** A version of the line's messages: an integer from 1. */
function protocol(value: unknown, at: string, out: Out): void {
  count(value, at, out)
  if (value === 0) out.push(`${at} is 0, and versions start at 1`)
}
function bytes(value: unknown, at: string, out: Out): void {
  if (typeof value !== 'string' || value.length % 4 !== 0 || !BASE64.test(value)) out.push(`${at} is not base64 with its padding`)
}
function time(value: unknown, at: string, out: Out): void {
  if (timeOf(value) === null) out.push(`${at} is not a time such as 2026-12-23T10:15:00Z`)
}
function oneOf(value: unknown, at: string, allowed: readonly string[], out: Out): void {
  if (typeof value !== 'string' || !allowed.includes(value)) out.push(`${at} is not one of ${allowed.join(', ')}`)
}
function versionOne(value: Obj, at: string, out: Out): void {
  if (value['v'] !== 1) out.push(`${field(at, 'v')} is not 1`)
}
/** A document of a room names that room. */
function sameRoom(value: unknown, room: unknown, at: string, out: Out): void {
  if (matches(value, HEX_64) && matches(room, HEX_64) && value !== room) out.push(`${at} names another room than the message's`)
}

/** The number the node's key gave a statement of the log after its open: an integer from 1. */
function numbered(doc: Obj, at: string, out: Out): void {
  count(doc['seq'], field(at, 'seq'), out)
  if (doc['seq'] === 0) out.push(`${field(at, 'seq')} is 0, which is the room's open`)
}

/** An integer from 1, such as a turn, a link's number or a release's. */
function fromOne(value: unknown, at: string, out: Out): void {
  count(value, at, out)
  if (value === 0) out.push(`${at} is 0, and the first is 1`)
}

/** The highest number a link takes: its key is derived from the number in four bytes. */
const LINK_NUMBER_MAX = 2 ** 32 - 1

/** A node's private link: its number and its public key. */
function linkProblems(value: unknown, at: string, out: Out): void {
  if (!isObj(value)) {
    out.push(`${at} is not an object`)
    return
  }
  fromOne(value['number'], `${at}.number`, out)
  if (typeof value['number'] === 'number' && value['number'] > LINK_NUMBER_MAX) out.push(`${at}.number is above ${LINK_NUMBER_MAX}`)
  key(value['public'], `${at}.public`, out)
}

/** The people an audience keeps: keys in ascending order, each once, so one list is written one way. */
function keepsProblems(value: unknown, at: string, out: Out): void {
  if (!Array.isArray(value)) {
    out.push(`${at} is not a list`)
    return
  }
  for (const [i, person] of (value as unknown[]).entries()) {
    key(person, `${at}[${i}]`, out)
    if (i > 0 && String(value[i - 1]) >= String(person)) out.push(`${at}[${i}] is not above the one before it`)
  }
}

/** The characters of a key of 32 bytes sealed for a link: a nonce of 12, the key and a tag of 16, in base64. */
const LINK_BOX_CHARS = 80

type FieldRule = (value: unknown, at: string, out: Out) => void
const linkBox: FieldRule = (value, at, out) => {
  bytes(value, at, out)
  if (typeof value === 'string' && value.length !== LINK_BOX_CHARS) out.push(`${at} is not a box of 60 bytes`)
}
const LIVE_ANSWER: Readonly<Record<string, FieldRule>> = {
  link: linkProblems,
  relay: (value, at, out) => {
    if (typeof value !== 'string' || !isRelayUrl(value)) out.push(`${at} is not a relay's address the app connects to`)
  },
  epoch: count,
  box: linkBox,
}
const RELEASE_ANSWER: Readonly<Record<string, FieldRule>> = { link: linkProblems, release: fromOne, digest: key, box: linkBox }

/** A document the node's key signs for the log: a statement's fields, its number, the purpose's own, and its issuer the message's room. */
const KEY_SIGNED: Readonly<Record<string, Rules>> = {
  'room-open': (doc, at, out) => {
    if (doc['seq'] !== 0) out.push(`${field(at, 'seq')} is not 0, the number of a room's open`)
    key(doc['subject'], field(at, 'subject'), out)
    if (!matches(doc['node'], ID)) out.push(`${field(at, 'node')} is not a block's id`)
  },
  'member-grant': (doc, at, out) => {
    numbered(doc, at, out)
    key(doc['subject'], field(at, 'subject'), out)
    oneOf(doc['role'], field(at, 'role'), ['edit', 'view'], out)
    // A role change names the grant it replaces, numbered before it.
    const changes = doc['changes']
    if (changes === undefined) return
    count(changes, field(at, 'changes'), out)
    if (typeof changes === 'number' && typeof doc['seq'] === 'number' && changes >= doc['seq'])
      out.push(`${field(at, 'changes')} is not below the grant's own seq`)
  },
  'member-removal': (doc, at, out) => {
    numbered(doc, at, out)
    key(doc['subject'], field(at, 'subject'), out)
  },
  epoch: (doc, at, out) => {
    numbered(doc, at, out)
    count(doc['epoch'], field(at, 'epoch'), out)
    if (doc['epoch'] === 0) out.push(`${field(at, 'epoch')} is 0, which the room's open starts`)
  },
  'node-audience': (doc, at, out) => {
    numbered(doc, at, out)
    const { turn, after, audience, keeps } = doc
    fromOne(turn, field(at, 'turn'), out)
    count(after, field(at, 'after'), out)
    if (typeof turn === 'number' && typeof after === 'number' && after >= turn) out.push(`${field(at, 'after')} is not below turn`)
    oneOf(audience, field(at, 'audience'), NODE_AUDIENCES, out)
    keepsProblems(keeps, field(at, 'keeps'), out)
    // The instance is named exactly where a public page stands on one, and the link exactly where one opens the node.
    if (audience === 'everyone') {
      if (!matches(doc['domain'], DOMAIN)) out.push(`${field(at, 'domain')} is not an instance's domain`)
    } else if (doc['domain'] !== undefined) out.push(`${field(at, 'domain')} is given where no public page stands`)
    if (audience === 'link-view' || audience === 'link-edit') linkProblems(doc['link'], field(at, 'link'), out)
    else if (doc['link'] !== undefined) out.push(`${field(at, 'link')} is given where no link opens the node`)
  },
  'link-answer': (doc, at, out) => {
    numbered(doc, at, out)
    fromOne(doc['turn'], field(at, 'turn'), out)
    key(doc['audience'], field(at, 'audience'), out)
    const opens = doc['opens']
    oneOf(opens, field(at, 'opens'), LINK_OPENS, out)
    // Each kind names its own members alone, so no answer reads as two.
    const own = opens === 'live' ? LIVE_ANSWER : opens === 'release' ? RELEASE_ANSWER : {}
    for (const name of ['link', 'relay', 'epoch', 'release', 'digest', 'box']) {
      const rule = own[name]
      if (rule !== undefined) rule(doc[name], field(at, name), out)
      else if (doc[name] !== undefined) out.push(`${field(at, name)} is given where the link opens no such thing`)
    }
  },
}

/**
 * The node's answer to a request its invitation can't take (`JoinAnswer`). It is held apart
 * from `KEY_SIGNED`, so no relay or member ever takes one as a control document.
 */
const ANSWER: Readonly<Record<string, Rules>> = {
  'join-answer': (doc, at, out) => {
    key(doc['subject'], field(at, 'subject'), out)
    if (!matches(doc['invite'], INVITE_ID)) out.push(`${field(at, 'invite')} is not 32 lowercase hex characters`)
    oneOf(doc['answer'], field(at, 'answer'), ['used', 'ended'], out)
    if (doc['card'] !== undefined) bytes(doc['card'], field(at, 'card'), out)
  },
}

/** The bytes of an owner wrap's box: a one-time key of 32, a nonce of 12, the node key's seed of 32 and a tag of 16, in base64. */
const OWNER_BOX_CHARS = 124

/**
 * The node's key wrapped for its owner (`OwnerWrap`). It is held apart from `KEY_SIGNED`, as the
 * answer is, so no relay or member ever takes one as a control document.
 */
const OWNER_WRAP: Readonly<Record<string, Rules>> = {
  'owner-wrap': (doc, at, out) => {
    key(doc['subject'], field(at, 'subject'), out)
    oneOf(doc['kind'], field(at, 'kind'), ['person', 'device'], out)
    bytes(doc['box'], field(at, 'box'), out)
    if (typeof doc['box'] === 'string' && doc['box'].length !== OWNER_BOX_CHARS) out.push(`${field(at, 'box')} is not a box of 92 bytes`)
  },
}

function keySignedProblems(doc: Obj, at: string, room: unknown, out: Out, table: Readonly<Record<string, Rules>> = KEY_SIGNED): void {
  const rules = typeof doc['purpose'] === 'string' ? table[doc['purpose']] : undefined
  if (rules === undefined) {
    out.push(`${field(at, 'purpose')} is not one of ${Object.keys(table).join(', ')}`)
    return
  }
  versionOne(doc, at, out)
  key(doc['issuer'], field(at, 'issuer'), out)
  sameRoom(doc['issuer'], room, field(at, 'issuer'), out)
  time(doc['issued_at'], field(at, 'issued_at'), out)
  if (!matches(doc['sig'], SIGNATURE)) out.push(`${field(at, 'sig')} is not 128 lowercase hex characters`)
  rules(doc, at, out)
}

/** Where a document a device signs keeps its body, and what the body is held to. */
interface DeviceSigned {
  member: string
  rules: Rules
}

/** A document a device signs: `{ <member>: body, sig, signer }`, its body held to its rules and, given one, to the message's room. */
function deviceSignedProblems(doc: unknown, at: string, room: unknown, { member, rules }: DeviceSigned, out: Out): void {
  if (!isObj(doc)) {
    out.push(`${at} is not an object`)
    return
  }
  const body = doc[member]
  const where = field(at, member)
  if (isObj(body)) {
    versionOne(body, where, out)
    if (room !== undefined) {
      key(body['room'], field(where, 'room'), out)
      sameRoom(body['room'], room, field(where, 'room'), out)
    }
    rules(body, where, out)
  } else out.push(`${where} is not an object`)
  proofProblems(doc, out, at)
}

const LEAVE: DeviceSigned = {
  member: 'leave',
  rules: (body, at, out) => {
    key(body['person'], field(at, 'person'), out)
    count(body['grant'], field(at, 'grant'), out)
    time(body['left_at'], field(at, 'left_at'), out)
  },
}
const ACCEPT: DeviceSigned = {
  member: 'accept',
  rules: (body, at, out) => {
    key(body['person'], field(at, 'person'), out)
    count(body['grant'], field(at, 'grant'), out)
    time(body['accepted_at'], field(at, 'accepted_at'), out)
  },
}
const LINK_JOIN: DeviceSigned = {
  member: 'join',
  rules: (body, at, out) => {
    fromOne(body['turn'], field(at, 'turn'), out)
    key(body['person'], field(at, 'person'), out)
    time(body['joined_at'], field(at, 'joined_at'), out)
  },
}
const WRAP: DeviceSigned = {
  member: 'wrap',
  rules: (body, at, out) => {
    key(body['to'], field(at, 'to'), out)
    oneOf(body['kind'], field(at, 'kind'), ['person', 'device'], out)
    count(body['epoch'], field(at, 'epoch'), out)
    bytes(body['box'], field(at, 'box'), out)
  },
}
const JOIN: DeviceSigned = {
  member: 'request',
  rules: (body, at, out) => {
    if (!matches(body['invite'], INVITE_ID)) out.push(`${field(at, 'invite')} is not 32 lowercase hex characters`)
    key(body['person'], field(at, 'person'), out)
    key(body['proof'], field(at, 'proof'), out)
    bytes(body['card'], field(at, 'card'), out)
    time(body['requested_at'], field(at, 'requested_at'), out)
  },
}
const HELLO: DeviceSigned = {
  member: 'hello',
  rules: (body, at, out) => {
    key(body['challenge'], field(at, 'challenge'), out)
    if (typeof body['relay'] !== 'string' || !isRelayUrl(body['relay'])) out.push(`${field(at, 'relay')} is not a relay's address the app connects to`)
  },
}

/** One of a room's control documents (`RoomControl`), told apart by its body's member or its purpose. */
function controlProblems(doc: unknown, at: string, room: unknown, out: Out): void {
  if (!isObj(doc)) out.push(`${at} is not an object`)
  else if (doc['leave'] !== undefined) deviceSignedProblems(doc, at, room, LEAVE, out)
  else if (doc['accept'] !== undefined) deviceSignedProblems(doc, at, room, ACCEPT, out)
  else if (doc['join'] !== undefined) {
    deviceSignedProblems(doc, at, room, LINK_JOIN, out)
    if (!matches(doc['link_sig'], SIGNATURE)) out.push(`${field(at, 'link_sig')} is not 128 lowercase hex characters`)
  } else if (doc['wrap'] !== undefined) deviceSignedProblems(doc, at, room, WRAP, out)
  else keySignedProblems(doc, at, room, out)
}

/** A join answer, which the node's key signs, for the message's room. */
function answerProblems(doc: unknown, room: unknown, out: Out): void {
  if (isObj(doc)) keySignedProblems(doc, 'answer', room, out, ANSWER)
  else out.push('answer is not an object')
}

/** An owner wrap, which the node's key signs, for the message's room. */
function ownerWrapProblems(doc: unknown, room: unknown, out: Out): void {
  if (isObj(doc)) keySignedProblems(doc, 'wrap', room, out, OWNER_WRAP)
  else out.push('wrap is not an object')
}

/** N2's change envelope of one of `kinds` for the message's room and an epoch of it: its body, or null where it holds none. */
function envelopeProblems(message: Obj, kinds: readonly string[], out: Out): Obj | null {
  const envelope = message['envelope']
  if (!isObj(envelope)) {
    out.push('envelope is not an object')
    return null
  }
  // The envelope's own sentences name its fields from itself; a whole-document one is said by the message's walk.
  for (const problem of signedChangeProblems(envelope)) if (!problem.startsWith('the ')) out.push(`envelope.${problem}`)
  const change = envelope['change']
  if (!isObj(change)) return null
  sameRoom(change['room'], message['room'], 'envelope.change.room', out)
  count(change['epoch'], 'envelope.change.epoch', out)
  oneOf(change['kind'], 'envelope.change.kind', kinds, out)
  return change
}

/** A record: its envelope, with the peer whose operations it holds and what a checkpoint covers, and its sealed bytes. */
function recordProblems(message: Obj, out: Out): void {
  const change = envelopeProblems(message, ['update', 'checkpoint'], out)
  bytes(message['bytes'], 'bytes', out)
  if (change === null) return
  if (!matches(change['peer'], PEER) || BigInt(change['peer']) > PEER_MAX) out.push('envelope.change.peer is not a 64-bit number in decimal')
  const checkpoint = change['kind'] === 'checkpoint'
  if (checkpoint) count(message['covers'], 'covers', out)
  else if (message['covers'] !== undefined) out.push('covers is given for a record that is no checkpoint')
}

/** The mark a relay drew for what it stored. */
const MARK = /^[0-9a-f]{32}$/
function mark(value: unknown, at: string, out: Out): void {
  if (!matches(value, MARK)) out.push(`${at} is not 32 lowercase hex characters`)
}
/** A mark, or null where there is none to name. */
function markOrNull(value: unknown, at: string, out: Out): void {
  if (value !== null) mark(value, at, out)
}
/** A number with its mark, null exactly where the number is 0. */
function placeProblems(value: unknown, at: string, out: Out): void {
  if (!isObj(value)) {
    out.push(`${at} is not an object`)
    return
  }
  count(value['n'], `${at}.n`, out)
  if (value['n'] !== 0) mark(value['mark'], `${at}.mark`, out)
  else if (value['mark'] !== null) out.push(`${at}.mark is given where nothing is stored`)
}

const LIMITS = ['record', 'checkpoint', 'room', 'members', 'joined', 'knocks', 'knock', 'rooms'] as const

/** A part of a longer message, which either end sends. */
const part: Rules = (m, _at, out) => {
  count(m['n'], 'n', out)
  count(m['of'], 'of', out)
  if (typeof m['n'] === 'number' && typeof m['of'] === 'number' && m['n'] >= m['of']) out.push('n is not below of')
  if (typeof m['data'] !== 'string') out.push('data is not a string')
}

/** What is wrong with the shape of `doc` as a control document of `room`, by itself: nothing for one that fits. */
export function roomControlProblems(doc: unknown, room: unknown): string[] {
  const out: string[] = []
  controlProblems(doc, 'control', room, out)
  return out
}

/** An epoch travels with the wraps of its key, one at least, and nothing else does. */
function epochWrapsProblems({ control, wraps, room }: Obj, out: Out): void {
  const epoch = isObj(control) && control['purpose'] === 'epoch' ? control['epoch'] : undefined
  if (epoch === undefined) {
    if (wraps !== undefined) out.push('wraps is given for a document that is no epoch')
    return
  }
  if (!Array.isArray(wraps) || wraps.length === 0) {
    out.push('wraps is not a list of the wraps of the epoch’s key')
    return
  }
  for (const [i, wrap] of (wraps as unknown[]).entries()) {
    if (!isObj(wrap) || !isObj(wrap['wrap']) || wrap['wrap']['epoch'] !== epoch) out.push(`wraps[${i}] is no wrap of the epoch’s key`)
    else controlProblems(wrap, `wraps[${i}]`, room, out)
  }
}

/** The rules of each message a member's Aleph sends, by its type. */
const CLIENT: Readonly<Record<string, Rules>> = {
  hello: (m, _at, out) => {
    protocol(m['protocol'], 'protocol', out)
    deviceSignedProblems(m['hello'], 'hello', undefined, HELLO, out)
  },
  open: (m, _at, out) => {
    count(m['id'], 'id', out)
    if (isObj(m['control']) && m['control']['purpose'] !== 'room-open') out.push('control is not a room-open document')
    controlProblems(m['control'], 'control', m['room'], out)
  },
  follow: (m, _at, out) => {
    count(m['control'], 'control', out)
    count(m['record'], 'record', out)
    const marks = m['marks']
    if (!isObj(marks)) out.push('marks is not an object')
    else for (const log of ['control', 'record']) markOrNull(marks[log], `marks.${log}`, out)
  },
  'put-back': (m, _at, out) => {
    count(m['id'], 'id', out)
    const controls = m['controls']
    if (!Array.isArray(controls) || controls.length === 0 || controls.length > PUT_BACK_MOST) out.push(`controls is not a list of 1 to ${PUT_BACK_MOST}`)
    else for (const [i, control] of (controls as unknown[]).entries()) controlProblems(control, `controls[${i}]`, m['room'], out)
  },
  'put-control': (m, _at, out) => {
    count(m['id'], 'id', out)
    if (m['joins'] !== undefined) count(m['joins'], 'joins', out)
    controlProblems(m['control'], 'control', m['room'], out)
    epochWrapsProblems(m, out)
  },
  'put-record': (m, _at, out) => {
    count(m['id'], 'id', out)
    recordProblems(m, out)
    if (m['covers'] !== undefined) markOrNull(m['covers_mark'], 'covers_mark', out)
    else if (m['covers_mark'] !== undefined) out.push('covers_mark is given for a record that is no checkpoint')
  },
  'put-reading': (m, _at, out) => {
    count(m['id'], 'id', out)
    const change = envelopeProblems(m, ['reading'], out)
    if (change?.['peer'] !== undefined) out.push('envelope.change.peer is given for a reading copy')
    bytes(m['bytes'], 'bytes', out)
  },
  presence: (m, _at, out) => {
    count(m['epoch'], 'epoch', out)
    bytes(m['bytes'], 'bytes', out)
  },
  knock: (m, _at, out) => {
    count(m['id'], 'id', out)
    deviceSignedProblems(m['request'], 'request', m['room'], JOIN, out)
  },
  'turn-away': (m, _at, out) => {
    count(m['id'], 'id', out)
    answerProblems(m['answer'], m['room'], out)
  },
  'put-owner-wrap': (m, _at, out) => {
    count(m['id'], 'id', out)
    ownerWrapProblems(m['wrap'], m['room'], out)
  },
  ping: () => {},
  part,
}

/** The rules of each message a relay sends, by its type. */
const SERVER: Readonly<Record<string, Rules>> = {
  challenge: (m, _at, out) => {
    const range = m['protocol']
    if (isObj(range)) {
      protocol(range['oldest'], 'protocol.oldest', out)
      protocol(range['newest'], 'protocol.newest', out)
      if (Number(range['oldest']) > Number(range['newest'])) out.push('protocol.oldest is above protocol.newest')
    } else out.push('protocol is not an object')
    key(m['challenge'], 'challenge', out)
  },
  welcome: (m, _at, out) => {
    key(m['person'], 'person', out)
    key(m['device'], 'device', out)
    const limits = m['limits']
    if (isObj(limits)) for (const name of LIMITS) count(limits[name], `limits.${name}`, out)
    else out.push('limits is not an object')
  },
  control: (m, _at, out) => {
    count(m['n'], 'n', out)
    mark(m['mark'], 'mark', out)
    count(m['records'], 'records', out)
    controlProblems(m['control'], 'control', m['room'], out)
  },
  'caught-up': (m, _at, out) => {
    placeProblems(m['control'], 'control', out)
    placeProblems(m['record'], 'record', out)
  },
  'went-back': () => {},
  record: (m, _at, out) => {
    count(m['n'], 'n', out)
    mark(m['mark'], 'mark', out)
    recordProblems(m, out)
  },
  ack: (m, _at, out) => {
    count(m['id'], 'id', out)
    count(m['n'], 'n', out)
    markOrNull(m['mark'], 'mark', out)
  },
  presence: (m, _at, out) => {
    key(m['device'], 'device', out)
    count(m['epoch'], 'epoch', out)
    bytes(m['bytes'], 'bytes', out)
  },
  knock: (m, _at, out) => {
    count(m['n'], 'n', out)
    deviceSignedProblems(m['request'], 'request', m['room'], JOIN, out)
  },
  'turned-away': (m, _at, out) => {
    answerProblems(m['answer'], m['room'], out)
  },
  'owner-wrap': (m, _at, out) => {
    ownerWrapProblems(m['wrap'], m['room'], out)
  },
  granted: (m, _at, out) => {
    key(m['owner'], 'owner', out)
    if (!matches(m['node'], ID)) out.push("node is not a block's id")
  },
  'needs-wrap': (m, _at, out) => {
    count(m['epoch'], 'epoch', out)
    const devices = m['devices']
    if (!Array.isArray(devices)) out.push('devices is not a list')
    else {
      for (const [i, statement] of (devices as unknown[]).entries()) {
        if (isObj(statement)) statementShapeProblems(statement, `devices[${i}]`, out)
        else out.push(`devices[${i}] is not an object`)
      }
    }
  },
  error: (m, _at, out) => {
    if (!matches(m['code'], WORD)) out.push('code is not a lowercase word of at most 32 characters')
    if (typeof m['message'] !== 'string') out.push('message is not a string')
    if (m['id'] !== undefined) count(m['id'], 'id', out)
  },
  pong: () => {},
  part,
  'part-ack': (m, _at, out) => {
    count(m['n'], 'n', out)
  },
}

/** The messages that name no room, every other one names its room. */
const ROOMLESS = new Set(['hello', 'challenge', 'welcome', 'ping', 'pong', 'part', 'part-ack'])

function messageProblems(value: unknown, rules: Readonly<Record<string, Rules>>): string[] {
  if (!isObj(value)) return ['the message is not an object']
  const type = value['type']
  const own = typeof type === 'string' ? rules[type] : undefined
  if (type === undefined || own === undefined) return [`type is not one of ${Object.keys(rules).join(', ')}`]
  const out: Out = []
  // An error names a room only when it is about one.
  if (!ROOMLESS.has(type as string) && !(type === 'error' && value['room'] === undefined)) key(value['room'], 'room', out)
  own(value, '', out)
  deepProblems(value, '', out, 'the message')
  return [...new Set(out)]
}

/** What is wrong with `value` as a message a member's Aleph sends to a relay; empty when its shape is one. No signature is checked. */
export function relayClientMessageProblems(value: unknown): string[] {
  return messageProblems(value, CLIENT)
}

/** What is wrong with `value` as a message a relay sends; empty when its shape is one. No signature is checked. */
export function relayServerMessageProblems(value: unknown): string[] {
  return messageProblems(value, SERVER)
}

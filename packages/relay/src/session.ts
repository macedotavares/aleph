// One connection to the relay (docs/plans/shared-node.md, D36 to D39): a challenge, a hello
// signed under `relay-hello`, then the messages of `types/relay.ts`. A record is acknowledged
// with its number once it is stored, and passed on to the room's other followers. Presence is
// passed on and never kept. A message sent in parts is put together before it is read, each part
// answered with `part-ack`. What a session holds (its hello, the rooms it follows and a message
// half received) lives as long as its connection at most, and a restart loses nothing by dropping
// it.

import { randomBytes } from 'node:crypto'
import { checkRelayHello } from '@aleph/identity'
import {
  RELAY_PROTOCOLS,
  relayClientMessageProblems,
  relayMessageBound,
  RelayParts,
  type ControlPurpose,
  type DeviceStatement,
  type KeyWrap,
  type PublicKeyHex,
  type RelayClientMessage,
  type RelayErrorCode,
  type RelayPart,
  type RelayServerMessage,
} from '@aleph/shared'
import {
  answerFor,
  controlsAfter,
  endingsFor,
  isAhead,
  knock,
  knocksOf,
  lastOf,
  mayFollow,
  openRoom,
  ownerWrapsFor,
  putBack,
  putControl,
  putOwnerWrap,
  putRecord,
  recordOut,
  removalsFor,
  roomGranted,
  roomsGranted,
  rosterNow,
  turnAway,
  type Caller,
  type Refusal,
  type RoomContext,
  type Ruled,
  type TakenBack,
} from './rooms.js'
import { putReading } from './readings.js'
import type { RoomRow, StoredRecord } from './store.js'

/** Where a session's messages go: its socket, as the server wraps it. */
export interface Line {
  send: (message: RelayServerMessage) => void
  close: (code: number, reason: string) => void
}

/** A connection that has said hello: who it is, the statement that vouches for its device, and the rooms it follows. */
export interface Session {
  caller: () => (Caller & { statement: DeviceStatement }) | null
  follows: Set<PublicKeyHex>
  line: Line
  /** Takes one message as it arrived: its text, or null for bytes, which the relay never reads. */
  receive: (text: string | null) => void
  /** The connection ended: what was held for it goes. */
  end: () => void
}

/** What every session shares: the rules' context, the relay's address for the hello, the other sessions, and the log. */
export interface Hub {
  ctx: RoomContext
  /** The address devices reach the relay at, which a hello names. */
  address: () => string
  sessions: () => Iterable<Session>
  /** Sends `message` to the line, after the delay the operator set for measuring. */
  deliver: (line: Line, message: RelayServerMessage) => void
  /** Calls `then` after `ms`, and answers how to call it off. */
  wait: (ms: number, then: () => void) => () => void
  log: (line: string) => void
}

/** The close code for a hello that fails: a message that breaks the relay's policy. */
const POLICY = 1008
/** The close code for a message longer than the relay takes. */
const TOO_BIG = 1009
/** How long a message half received is held with no further part of it. */
export const PART_HOLD_MS = 60_000

/** A message once it is whole: every one but a part. */
type Whole = Exclude<RelayClientMessage, RelayPart>
type Message<T extends RelayClientMessage['type']> = Extract<RelayClientMessage, { type: T }>
type Handler<T extends RelayClientMessage['type']> = (session: Session, caller: Caller, message: Message<T>) => void

/** The sessions that follow `room` but `except`, optionally only those `which` picks. */
function followers(hub: Hub, room: PublicKeyHex, except?: Session, which: (session: Session) => boolean = () => true): Session[] {
  return [...hub.sessions()].filter((session) => session !== except && session.follows.has(room) && which(session))
}

/**
 * Tells the room's followers which of its members' connected devices lack a wrap of the
 * room's current content key (D26), so a device that holds the key wraps it for them. Sent
 * when a device follows and when a control document is added. Each lacking device is named
 * by the statement its person signed.
 */
function askForWraps(hub: Hub, room: PublicKeyHex): void {
  const row = hub.ctx.store.room(room)
  const roster = row === undefined ? null : rosterNow(hub.ctx, row)
  if (roster === null) return
  const members = new Set(roster.members.map((member) => member.person))
  const lacking = new Map<PublicKeyHex, DeviceStatement>()
  for (const session of hub.sessions()) {
    const who = session.caller()
    if (who === null || !session.follows.has(room) || !members.has(who.person)) continue
    if (!hub.ctx.store.hasWrap(room, roster.epoch, who.device)) lacking.set(who.device, who.statement)
  }
  if (lacking.size === 0) return
  const message: RelayServerMessage = { type: 'needs-wrap', room, epoch: roster.epoch, devices: [...lacking.values()] }
  // Every follower hears it: a device that lacks a wrap on the relay may still hold the key, as the owner's that made it does.
  for (const session of hub.sessions()) if (session.follows.has(room)) hub.deliver(session.line, message)
}

/**
 * Sends a following device what it lacks: the control documents after its last, then `caught-up`, then the records
 * after its last, with the checkpoint when it hasn't heard that one (D28). The documents go in the order
 * they were stored, so someone removed and named again is sent the removal first: `caught-up` says the log is whole,
 * and it is said when there was nothing to replay too, since a member judges their place only after it. A device ahead
 * of this relay, which was put back to an older copy, is told so and sent the room from its start.
 */
function catchUp(hub: Hub, session: Session, heard: Message<'follow'>, row: RoomRow): void {
  const { room } = heard
  const ahead = isAhead(hub.ctx, row, heard)
  const message = ahead ? { control: 0, record: 0 } : heard
  const send = (out: RelayServerMessage): void => {
    hub.deliver(session.line, out)
  }
  if (ahead) {
    if (!hub.ctx.wentBack.has(room)) hub.log(`A device of room ${room.slice(0, 8)} is ahead of this relay, which was put back to an older copy.`)
    hub.ctx.wentBack.add(room)
    send({ type: 'went-back', room })
  }
  for (const control of controlsAfter(hub.ctx, room, message.control)) send({ type: 'control', room, ...control } as RelayServerMessage)
  send({ type: 'caught-up', room, ...lastOf(hub.ctx, row) })
  const checkpoint = hub.ctx.store.checkpoint(room)
  const fromCheckpoint = checkpoint !== undefined && message.record < checkpoint.n
  const tail = hub.ctx.store.records(room, fromCheckpoint ? Math.max(checkpoint.covers, message.record) : message.record)
  const pending: Array<StoredRecord & { covers?: number }> = fromCheckpoint ? [...tail, checkpoint].sort((a, b) => a.n - b.n) : tail
  for (const record of pending) {
    const covers = record.covers === undefined ? {} : { covers: record.covers }
    send({ type: 'record', room, n: record.n, mark: record.mark, ...recordOut(record), ...covers })
  }
}

/** After a document that may end a membership: the sessions whose person is no longer a member stop following the room. */
function dropFormerMembers(hub: Hub, room: PublicKeyHex): void {
  const row = hub.ctx.store.room(room)
  const roster = row === undefined ? null : rosterNow(hub.ctx, row)
  const members = new Set(roster?.members.map((member) => member.person) ?? [])
  for (const session of hub.sessions()) {
    const who = session.caller()
    if (who !== null && !members.has(who.person)) session.follows.delete(room)
  }
}

/** After a wrap for a person's own key: their devices that don't follow `room` yet hear that its owner named them a member. */
function tellGranted(hub: Hub, person: PublicKeyHex, room: PublicKeyHex): void {
  const row = roomGranted(hub.ctx, person, room)
  if (row === null) return
  for (const session of hub.sessions()) {
    if (session.caller()?.person === person && !session.follows.has(room))
      hub.deliver(session.line, { type: 'granted', room, node: row.node, owner: row.owner })
  }
}

/** Tells of a document the log just took: each of `to` is sent it, and a person it wraps the key for hears where they were named. */
function passOn(hub: Hub, room: PublicKeyHex, put: TakenBack, to: readonly Session[]): void {
  const { n, mark, records, control, purpose } = put
  for (const other of to) hub.deliver(other.line, { type: 'control', room, n, mark, records, control })
  if (purpose === 'wrap' && (control as KeyWrap).wrap.kind === 'person') tellGranted(hub, (control as KeyWrap).wrap.to, room)
}

/** The documents that may end someone's membership: an audience does for those who came by the link and aren't kept. */
const ENDS: ReadonlySet<ControlPurpose> = new Set(['member-removal', 'member-leave', 'node-audience'])

/** What a new document changes for who is connected: a former member follows no more, and a key some lack is asked for. */
function settle(hub: Hub, room: PublicKeyHex, taken: ReadonlyArray<Pick<TakenBack, 'purpose'>>): void {
  if (taken.some(({ purpose }) => ENDS.has(purpose))) dropFormerMembers(hub, room)
  if (taken.length > 0) askForWraps(hub, room)
}

/** Answers a follow the room refuses, after what the one who asks may hear of it. */
function turnDown(hub: Hub, session: Session, caller: Caller, m: Message<'follow'>, allowed: Refusal): void {
  // Someone who was a member hears what ended it, as it was signed, before the refusal.
  // A device ahead of this relay hears them from the start: its numbers are another store's.
  const row = hub.ctx.store.room(m.room)
  const ahead = row !== undefined && isAhead(hub.ctx, row, m)
  if (ahead) hub.deliver(session.line, { type: 'went-back', room: m.room })
  if (allowed.code === 'not-allowed')
    for (const control of endingsFor(hub.ctx, m.room, caller.person, ahead ? 0 : m.control))
      hub.deliver(session.line, { type: 'control', room: m.room, ...control } as RelayServerMessage)
  hub.deliver(session.line, { type: 'error', code: allowed.code, message: allowed.message, room: m.room })
  // A person the owner turned away hears why, however long after the answer they ask again.
  const answered = allowed.code === 'not-allowed' ? answerFor(hub.ctx, m.room, caller.person) : undefined
  if (answered !== undefined) hub.deliver(session.line, { type: 'turned-away', room: m.room, answer: answered.answer })
}

function makeHandlers(hub: Hub) {
  const { ctx } = hub
  const fail = (session: Session, refusal: Refusal, extra: { id?: number; room?: PublicKeyHex }): void => {
    hub.deliver(session.line, { type: 'error', code: refusal.code, message: refusal.message, ...extra })
  }
  /** Answers a request with its `ack`, the number stored and its mark, or with its refusal, and says whether it was stored. */
  const answer = <T extends { n: number; mark?: string | null }>(
    session: Session,
    m: { id: number; room: PublicKeyHex },
    ruled: Ruled<T>,
  ): ruled is { ok: true } & T => {
    if (ruled.ok) hub.deliver(session.line, { type: 'ack', id: m.id, room: m.room, n: ruled.n, mark: ruled.mark ?? null })
    else fail(session, ruled, { id: m.id, room: m.room })
    return ruled.ok
  }
  const handlers: { [T in Exclude<Whole['type'], 'hello'>]: Handler<T> } = {
    open(session, caller, m) {
      answer(session, m, openRoom(ctx, caller, m.room, m.control))
    },
    follow(session, caller, m) {
      const allowed = mayFollow(ctx, caller, m.room)
      if (!allowed.ok) {
        turnDown(hub, session, caller, m, allowed)
        return
      }
      catchUp(hub, session, m, allowed.row)
      session.follows.add(m.room)
      if (caller.person === allowed.row.owner) for (const held of knocksOf(ctx, m.room)) hub.deliver(session.line, { type: 'knock', room: m.room, ...held })
      for (const wrap of ownerWrapsFor(ctx, caller, m.room)) hub.deliver(session.line, { type: 'owner-wrap', room: m.room, wrap })
      askForWraps(hub, m.room)
    },
    'put-control'(session, caller, m) {
      const put = putControl(ctx, caller, m.room, m.control, m)
      // One the log held already went to the room's followers as it was stored.
      if (!answer(session, m, put) || put.again) return
      passOn(hub, m.room, { ...put, control: m.control }, followers(hub, m.room, session))
      // The one who started an epoch hears its wraps too, after the answer: each has a place in the log it must know.
      for (const wrap of put.wraps) passOn(hub, m.room, wrap, [session, ...followers(hub, m.room, session)])
      settle(hub, m.room, [put])
    },
    'put-back'(session, caller, m) {
      const put = putBack(ctx, caller, m.room, m.controls)
      // The one who brought them hears them too, before the answer: each has a place in the log it must know.
      if (put.ok) for (const taken of put.taken) passOn(hub, m.room, taken, followers(hub, m.room))
      if (answer(session, m, put)) settle(hub, m.room, put.taken)
    },
    'put-record'(session, caller, m) {
      const put = putRecord(ctx, caller, m)
      if (!answer(session, m, put)) return
      const covers = m.covers === undefined ? {} : { covers: m.covers }
      const out: RelayServerMessage = { type: 'record', room: m.room, n: put.n, mark: put.mark, envelope: m.envelope, bytes: m.bytes, ...covers }
      for (const other of followers(hub, m.room, session)) hub.deliver(other.line, out)
    },
    'put-reading'(session, caller, m) {
      // The room's followers hold the node itself, so none is sent a copy of it.
      answer(session, m, putReading(ctx, caller, m))
    },
    presence(session, caller, m) {
      if (!session.follows.has(m.room)) {
        fail(session, { ok: false, code: 'not-allowed', message: 'A device sends presence only to a room it follows.' }, { room: m.room })
        return
      }
      if (Buffer.byteLength(m.bytes, 'base64') > ctx.config.limits.record) {
        fail(session, { ok: false, code: 'record-too-large', message: 'Presence is held to a record’s limit.' }, { room: m.room })
        return
      }
      const out: RelayServerMessage = { type: 'presence', room: m.room, device: caller.device, epoch: m.epoch, bytes: m.bytes }
      for (const other of followers(hub, m.room, session)) hub.deliver(other.line, out)
    },
    knock(session, caller, m) {
      const kept = knock(ctx, caller, m.room, m.request)
      if (!answer(session, m, kept)) return
      if (kept.answer !== undefined) {
        hub.deliver(session.line, { type: 'turned-away', room: m.room, answer: kept.answer })
        return
      }
      const owner = ctx.store.room(m.room)?.owner
      const out: RelayServerMessage = { type: 'knock', room: m.room, n: kept.n, request: m.request }
      for (const other of followers(hub, m.room, session, (s) => s.caller()?.person === owner)) hub.deliver(other.line, out)
    },
    'turn-away'(session, caller, m) {
      const put = turnAway(ctx, caller, m.room, m.answer)
      if (!answer(session, m, put)) return
      const out: RelayServerMessage = { type: 'turned-away', room: m.room, answer: m.answer }
      for (const other of hub.sessions()) if (other.caller()?.person === put.person) hub.deliver(other.line, out)
    },
    'put-owner-wrap'(session, caller, m) {
      if (!answer(session, m, putOwnerWrap(ctx, caller, m.room, m.wrap))) return
      // The owner's other devices alone hear it: no member is ever sent the node's key, wrapped or not.
      const out: RelayServerMessage = { type: 'owner-wrap', room: m.room, wrap: m.wrap }
      for (const other of followers(hub, m.room, session, (s) => s.caller()?.person === caller.person)) hub.deliver(other.line, out)
    },
    ping(session) {
      hub.deliver(session.line, { type: 'pong' })
    },
  }
  return handlers
}

/** The message `text` holds, or the sentence that says why it holds none. */
function messageIn(text: string | null): { message: RelayClientMessage } | { problem: string; id?: number } {
  if (text === null) return { problem: 'The relay reads text messages only.' }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    // why: text that is no JSON is no message, and it arrives from anyone.
    return { problem: 'The message is not JSON.' }
  }
  const problems = relayClientMessageProblems(value)
  if (problems.length === 0) return { message: value as RelayClientMessage }
  const id = (value as { id?: unknown } | null)?.id
  return { problem: `The message is malformed: ${problems[0] ?? ''}.`, ...(typeof id === 'number' ? { id } : {}) }
}

/**
 * The one message a session's device is sending in parts, held in memory until it is whole, or
 * until no part of it came for a while.
 */
function gatherer(hub: Hub, line: Line) {
  const parts = new RelayParts()
  let cancel: (() => void) | null = null
  const hold = (): void => {
    cancel?.()
    cancel = null
  }
  return {
    end(): void {
      hold()
      parts.clear()
    },
    /**
     * The whole message's text once its last part came, else null. A part of a message no longer
     * held isn't acknowledged, so the device hears nothing for it and sends the message again.
     */
    take(part: RelayPart): string | null {
      hold()
      const taken = parts.take(part, relayMessageBound(hub.ctx.config.limits.checkpoint))
      if (taken === 'broken') return null
      if (taken === 'too-long') {
        line.close(TOO_BIG, 'message too long')
        return null
      }
      hub.deliver(line, { type: 'part-ack', n: part.n })
      if (taken !== 'more') return taken.whole
      cancel = hub.wait(PART_HOLD_MS, () => {
        parts.clear()
      })
      return null
    },
  }
}

/**
 * A session over `line`: sends the challenge at once, and takes messages as they arrive. Every
 * refusal is an `error` message, and only a hello that fails ends the connection, since its
 * challenge is spent.
 */
export function startSession(hub: Hub, line: Line): Session {
  const challenge = randomBytes(32).toString('hex')
  let who: (Caller & { statement: DeviceStatement }) | null = null
  const handlers = makeHandlers(hub)
  const error = (code: RelayErrorCode, message: string, id?: number): void => {
    hub.deliver(line, { type: 'error', code, message, ...(id === undefined ? {} : { id }) })
  }
  const gather = gatherer(hub, line)
  /** Takes the device's hello, and welcomes it, or refuses it and ends the connection. */
  const greet = (message: Message<'hello'>): void => {
    if (who !== null) {
      error('bad-hello', 'This connection has said hello already.')
      return
    }
    // A device reads the range in the challenge first, so this answers only one that ignored it.
    if (message.protocol < RELAY_PROTOCOLS.oldest || message.protocol > RELAY_PROTOCOLS.newest) {
      error('bad-protocol', `This relay speaks versions ${RELAY_PROTOCOLS.oldest} to ${RELAY_PROTOCOLS.newest} of the messages.`)
      line.close(POLICY, 'bad protocol')
      return
    }
    const person = message.hello.signer.statement.issuer
    const check = checkRelayHello(message.hello, { challenge, relay: hub.address() }, { removals: removalsFor(hub.ctx, [person]) })
    if (!check.ok) {
      error('bad-hello', `The hello fails (${check.reason}).`)
      line.close(POLICY, 'bad hello')
      return
    }
    who = { person: check.person, device: check.device, statement: message.hello.signer.statement }
    hub.deliver(line, { type: 'welcome', person: check.person, device: check.device, limits: hub.ctx.config.limits })
    for (const { room, node, owner } of roomsGranted(hub.ctx, check.person)) hub.deliver(line, { type: 'granted', room, node, owner })
  }
  /** Acts on a whole message. */
  const act = (message: Whole): void => {
    if (message.type === 'hello') {
      greet(message)
      return
    }
    if (who === null) {
      error('no-hello', 'A connection says hello before anything else.', 'id' in message ? message.id : undefined)
      return
    }
    try {
      ;(handlers[message.type] as Handler<typeof message.type>)(session, who, message)
    } catch (fault) {
      // why: a fault in one message is the relay's. The device waiting on that request gets an answer naming it, and the connection goes on.
      hub.log(`The relay failed on a ${message.type} message: ${fault instanceof Error ? (fault.stack ?? fault.message) : String(fault)}`)
      error('internal', 'The relay failed on this message.', 'id' in message ? message.id : undefined)
    }
  }
  /** The message `text` holds, put together first when it is the last part of one; null when there is none to act on. */
  const whole = (text: string | null): Whole | null => {
    let read = messageIn(text)
    if (!('problem' in read) && read.message.type === 'part') {
      if (who === null) {
        error('no-hello', 'A connection says hello before anything else.')
        return null
      }
      const joined = gather.take(read.message)
      if (joined === null) return null
      read = messageIn(joined)
    }
    if ('problem' in read) error('malformed', read.problem, read.id)
    else if (read.message.type === 'part') error('malformed', 'A message sent in parts is no part itself.')
    else return read.message
    return null
  }
  const session: Session = {
    caller: () => who,
    follows: new Set(),
    line,
    receive(text) {
      const message = whole(text)
      if (message !== null) act(message)
    },
    end() {
      gather.end()
    },
  }
  hub.deliver(line, { type: 'challenge', protocol: RELAY_PROTOCOLS, challenge })
  return session
}

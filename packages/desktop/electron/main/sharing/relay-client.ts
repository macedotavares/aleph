// This computer's line to one relay (docs/plans/shared-node.md, D17,
// D36; the protocol is `@aleph/shared`'s `types/relay.ts`): one WebSocket for
// each relay address, whatever number of rooms it follows there.
//
//   the hello      the relay's challenge is signed by this device and sent
//                  back; nothing else is sent before the relay's welcome.
//   the version    the challenge names the versions of the messages the
//                  relay speaks, and the hello the newest both know. With
//                  none in common nothing is signed: the line says which
//                  side is behind (`apart`), and dials again every 30 s at
//                  most, since the relay may be updated meanwhile.
//   the follows    each room is followed again after every welcome, from the
//                  numbers its owner holds then, so nothing is asked twice
//                  and nothing is missed.
//   the outbox     a request waits there until its answer. Whatever has no
//                  answer when the line drops is sent again, in order, after
//                  the next welcome: a record sent twice is taken twice and
//                  reads the same (Loro's updates apply once).
//   the wait       a line that drops is dialled again after a wait that
//                  doubles from 1 s, and starts over at 1 s once a relay
//                  welcomes this device. It grows to 30 s with an empty
//                  outbox and to 5 s while a request waits there, so what a
//                  person did reaches a relay that came back within 5 s. A
//                  request made during a longer wait cuts it to 5 s. Each
//                  wait is drawn between half of that and all of it, so many
//                  computers don't dial one relay in the same second. A window
//                  that asks whether the relay answers, or a share, has the
//                  line dialled at once and counts as something waiting.
//   the wake       told that the computer woke or has a network again
//                  (`line-watch.ts`), the line is dialled at once.
//   the parts      no frame holds more than 256 KiB, either way: a longer
//                  message goes as parts and is put together before it is
//                  read (`relayFrames`). What was held of one goes with the
//                  line, and the follow asks for it again.
//   the heartbeat  a line with nothing received for 15 s sends `ping`, and is
//                  given up when no frame of any kind arrives in the 10 s
//                  after. The built-in socket has no ping of its own, so the
//                  protocol's is used.
//   the limits     a dial with no welcome in 10 s is given up. So is a line
//                  that leaves a request unanswered for 30 s, and the request
//                  goes again on the next. A part sent or received starts the
//                  30 s over, and each line given up that way in a row doubles
//                  it.
//
// What the relay says is data from outside: a message that isn't the
// protocol's shape is dropped. Nothing here writes a log: a request to join
// rides this line, and its link is a secret.

import {
  protocolBetween,
  RELAY_PROTOCOLS,
  relayFrames,
  relayMessageBound,
  RelayParts,
  relayServerMessageProblems,
  type PublicKeyHex,
  type RelayApart,
  type RelayClientMessage,
  type RelayErrorCode,
  type RelayHello,
  type RelayLimits,
  type RelayMarks,
  type RelayPart,
  type RelayProtocols,
  type RelayServerMessage,
} from '@aleph/shared'

/** The socket a line rides: the part of the web's `WebSocket` this file uses. */
export interface RelaySocket {
  send(text: string): void
  close(): void
  onopen: ((event: unknown) => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onclose: ((event: unknown) => void) | null
  onerror: ((event: unknown) => void) | null
}

/** Opens a socket to a relay's address. */
export type Dial = (url: string) => RelaySocket

/** A timer the line waits on, for a test to drive. */
export type Wait = (ms: number, then: () => void) => () => void

/** A request the relay answers with an `ack` or an `error`: every message with an `id`, written without it. */
export type RelayRequest = RelayClientMessage extends infer M ? (M extends { id: number } ? Omit<M, 'id'> : never) : never

/** What a device holds of a room, as its follow names it: the last numbers it heard, and their marks. */
export interface Heard {
  control: number
  record: number
  marks: RelayMarks
}
/** A followed room: the numbers to follow it from, and for a live node a promise of its events so far taken in. */
interface Following {
  from: () => Heard
  settled?: () => Promise<void>
}
/** A room this computer holds nothing of. */
export const NOTHING_HEARD: Heard = { control: 0, record: 0, marks: { control: null, record: null } }

/** The relay's answer to a request. `closed` is this line's own: it was stopped before the relay answered. */
export type RelayAnswer = { ok: true; n: number; mark: string | null } | { ok: false; code: RelayErrorCode | 'closed' }

/** A message the relay sends a follower: everything but the hello's two, a request's answer and the line's own. */
export type RelayEvent = Exclude<RelayServerMessage, RelayPart | { type: 'challenge' | 'welcome' | 'ack' | 'pong' | 'part-ack' }>

export interface RelayClientOptions {
  /** The relay's address, as the hello names it. */
  url: string
  /** Signs the relay's challenge as this device; null when this computer can't sign now, and the line is dropped for another try. */
  hello: (challenge: string) => Promise<RelayHello | null>
  /** Each message for a follower, in the relay's order. */
  on: (event: RelayEvent) => void
  /** The relay welcomed this device, and every follow was sent. */
  up?: (limits: RelayLimits) => void
  /** The line dropped. */
  down?: () => void
  /** The relay and this Aleph were found to share no version of the messages, or a different side is behind than before. */
  apart?: () => void
  /** The versions of the messages this side speaks, for a test to set. */
  protocols?: RelayProtocols
  /** The line is down with a request waiting. */
  stranded?: () => void
  /** Whether someone waits for the relay with no request made: a window that asks whether it answers, or a share. */
  waiting?: () => boolean
  dial?: Dial
  wait?: Wait
  /** The timer of a dial's and a request's time limits, for a test to drive; the runtime's own unless given. */
  limit?: Wait
  /** Draws a wait's place in its range, from 0 to 1, for a test to set. */
  random?: () => number
}

export const FIRST_WAIT_MS = 1000
/** The longest wait while a request has no answer, or someone waits for the relay. */
export const WAITING_WAIT_MS = 5000
export const LONGEST_WAIT_MS = 30_000
/** How long a dial has to reach the relay's welcome. */
export const DIAL_LIMIT_MS = 10_000
/** How long a request has for its answer on a line. */
export const REQUEST_LIMIT_MS = 30_000
/** How many times that limit doubles at most: 8 minutes. */
const LIMIT_DOUBLINGS = 4
/** How long a line receives nothing before it sends `ping`. */
export const PING_AFTER_MS = 15_000
/** How long after a `ping` a line has to receive something. */
export const PONG_LIMIT_MS = 10_000
/** The largest checkpoint a relay takes unless its welcome says another. */
const CHECKPOINT_BYTES = 16 * 1024 * 1024

/** A socket of the runtime's own (`WebSocket`, in Electron's main process and in Node), as the line drives one. */
export const webSocket: Dial = (url) => {
  const socket = new WebSocket(url)
  const made: RelaySocket = {
    send: (text) => {
      socket.send(text)
    },
    close: () => {
      socket.close()
    },
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
  }
  socket.onopen = (event) => made.onopen?.(event)
  socket.onmessage = (event) => made.onmessage?.({ data: event.data as unknown })
  socket.onclose = (event) => made.onclose?.(event)
  socket.onerror = (event) => made.onerror?.(event)
  return made
}

/** The timer a wait runs on in the app: a test hands in one of its own. */
export const timer: Wait = (ms, then) => {
  const handle = setTimeout(then, ms)
  return () => {
    clearTimeout(handle)
  }
}

/** The protocol's message `text` holds, or null when it holds none. */
function messageOf(text: string): RelayServerMessage | null {
  let message: unknown
  try {
    message = JSON.parse(text)
  } catch {
    // why: a frame that is no JSON is no message of the protocol; it is dropped.
    return null
  }
  return relayServerMessageProblems(message).length > 0 ? null : (message as RelayServerMessage)
}

interface Waiting {
  message: RelayRequest & { id: number }
  settle: (answer: RelayAnswer) => void
  /** Cancels its time limit on the line it was written to. */
  cancelLimit?: () => void
}

export class RelayClient {
  private socket: RelaySocket | null = null
  private welcomed = false
  private stopped = false
  private behind: RelayApart | null = null
  private delay = FIRST_WAIT_MS
  private cancelWait: (() => void) | null = null
  /** How long the wait that runs was set for. */
  private waitMs = 0
  private cancelDialLimit: (() => void) | null = null
  /** Cancels the heartbeat's timer: the one that sends a `ping`, or the one that waits for what follows it. */
  private cancelBeat: (() => void) | null = null
  /** The message whose parts are arriving. */
  private readonly parts = new RelayParts()
  private mostChars = relayMessageBound(CHECKPOINT_BYTES)
  /** The lines given up in a row over a request with no answer. */
  private unanswered = 0
  private nextId = 1
  /** Each followed room, with the numbers to follow it from. */
  private readonly rooms = new Map<PublicKeyHex, Following>()
  /** The rooms not followed yet on the line that stands: what came on the line before is still being taken in, and their requests wait behind the follow. */
  private readonly settling = new Set<PublicKeyHex>()
  /** The requests with no answer yet, in the order made. */
  private readonly outbox = new Map<number, Waiting>()
  private readonly dial: Dial
  private readonly wait: Wait
  private readonly random: () => number
  private readonly limit: Wait

  constructor(private readonly options: RelayClientOptions) {
    this.dial = options.dial ?? webSocket
    this.wait = options.wait ?? timer
    this.random = options.random ?? Math.random
    this.limit = options.limit ?? timer
  }

  /** Whether the relay welcomed this device on the line that stands. */
  get online(): boolean {
    return this.welcomed
  }

  /** The side that has to be updated before this line can go on, as the relay's last challenge had it; null while they share a version. */
  get apart(): RelayApart | null {
    return this.behind
  }

  /** Whether the line is down with a request that has no answer. */
  get stranded(): boolean {
    return !this.welcomed && this.outbox.size > 0
  }

  /** Dials the relay, and keeps dialling until `stop`. */
  start(): void {
    if (this.stopped || this.socket !== null || this.cancelWait !== null) return
    this.connect()
  }

  private connect(): void {
    this.cancelWait = null
    if (this.stopped) return
    let socket: RelaySocket
    try {
      socket = this.dial(this.options.url)
    } catch {
      // why: an address the socket refuses is tried again after the wait, as a line that drops is.
      this.retry()
      return
    }
    this.socket = socket
    socket.onmessage = (event) => {
      if (this.socket !== socket) return
      this.heard(event.data)
      // Any frame shows the line is alive.
      if (this.socket === socket && this.welcomed) this.beat(socket)
    }
    socket.onclose = () => {
      this.dropped(socket)
    }
    socket.onerror = () => {
      this.dropped(socket)
    }
    this.cancelDialLimit = this.limit(DIAL_LIMIT_MS, () => {
      this.dropped(socket)
    })
  }

  /** Starts the heartbeat over: a `ping` after a while with nothing received, and the line given up when nothing follows it. */
  private beat(socket: RelaySocket): void {
    this.cancelBeat?.()
    this.cancelBeat = this.limit(PING_AFTER_MS, () => {
      // The wait for what follows is set first: an answer may arrive as the ping is written.
      this.cancelBeat = this.limit(PONG_LIMIT_MS, () => {
        this.dropped(socket)
      })
      this.write({ type: 'ping' })
    })
  }

  private retry(): void {
    if (this.stopped || this.cancelWait !== null) return
    const waited = this.outbox.size > 0 || this.options.waiting?.() === true
    // A side that is behind is mended by an update, so nobody gains from a quicker try.
    const delay = this.behind !== null ? LONGEST_WAIT_MS : Math.min(this.delay, waited ? WAITING_WAIT_MS : LONGEST_WAIT_MS)
    this.delay = Math.min(this.delay * 2, LONGEST_WAIT_MS)
    this.dialAfter(delay)
    if (this.stranded) this.options.stranded?.()
  }

  /** Dials after a wait drawn between half of `most` and all of it. */
  private dialAfter(most: number): void {
    this.waitMs = Math.round((most * (1 + this.random())) / 2)
    this.cancelWait = this.wait(this.waitMs, () => {
      this.connect()
    })
  }

  /** A request was made with the line down: a wait longer than one with a request waiting is cut to that. */
  private hurry(): void {
    if (this.behind === null && this.cancelWait !== null && this.waitMs > WAITING_WAIT_MS) {
      this.cancelWait()
      this.dialAfter(WAITING_WAIT_MS)
    }
    this.options.stranded?.()
  }

  private dropped(socket: RelaySocket): void {
    if (this.socket !== socket) return
    this.letGo(socket)
    this.retry()
  }

  /** Closes the line's socket and hears no more of it. `down` is told when the line was up. */
  private letGo(socket: RelaySocket): void {
    this.endLimits()
    this.socket = null
    const was = this.welcomed
    this.welcomed = false
    socket.onmessage = socket.onclose = socket.onerror = socket.onopen = null
    try {
      socket.close()
    } catch {
      // why: a socket that already closed has nothing left to close.
    }
    if (was) this.options.down?.()
  }

  private endLimits(): void {
    this.settling.clear()
    this.cancelDialLimit?.()
    this.cancelDialLimit = null
    this.cancelBeat?.()
    this.cancelBeat = null
    this.parts.clear()
    for (const waiting of this.outbox.values()) {
      waiting.cancelLimit?.()
      delete waiting.cancelLimit
    }
  }

  private heard(data: unknown): void {
    const message = messageOf(typeof data === 'string' ? data : Buffer.from(data as ArrayBuffer).toString('utf8'))
    if (message === null) return
    if (message.type === 'part') this.gather(message)
    else this.read(message)
  }

  /** Acts on a whole message. */
  private read(event: Exclude<RelayServerMessage, RelayPart>): void {
    if (event.type === 'challenge') void this.answer(event.challenge, event.protocol)
    else if (event.type === 'welcome') this.welcome(event.limits)
    else if (event.type === 'ack') this.settle(event.id, { ok: true, n: event.n, mark: event.mark })
    else if (event.type === 'part-ack') this.progressed()
    else if (event.type === 'pong') return
    else if (event.type === 'error' && event.id !== undefined) this.settle(event.id, { ok: false, code: event.code })
    else this.options.on(event)
  }

  /** Takes a part of a longer message, and reads the message once it is whole. */
  private gather(part: RelayPart): void {
    this.progressed()
    const taken = this.parts.take(part, this.mostChars)
    if (taken === 'more') return
    // Parts out of turn or past any message's length: the line is given up, and the follow on the next asks again.
    if (typeof taken === 'string') {
      this.drop()
      return
    }
    const message = messageOf(taken.whole)
    if (message !== null && message.type !== 'part') this.read(message)
  }

  /** A large message is moving, one way or the other: the requests that wait behind it have their limit again. */
  private progressed(): void {
    for (const waiting of this.outbox.values()) if (waiting.cancelLimit !== undefined) this.startLimit(waiting)
  }

  private async answer(challenge: string, theirs: RelayProtocols): Promise<void> {
    const socket = this.socket
    const protocol = protocolBetween(this.options.protocols ?? RELAY_PROTOCOLS, theirs)
    if (typeof protocol !== 'number') {
      const news = this.behind !== protocol
      this.behind = protocol
      if (socket !== null) this.dropped(socket)
      if (news) this.options.apart?.()
      return
    }
    this.behind = null
    let hello: RelayHello | null = null
    try {
      hello = await this.options.hello(challenge)
    } catch {
      // why: a key store that can't sign now leaves no hello; the line is dropped and dialled again after the wait.
    }
    if (socket === null || this.socket !== socket) return
    if (hello === null) this.dropped(socket)
    else this.write({ type: 'hello', protocol, hello })
  }

  private welcome(limits: RelayLimits): void {
    this.welcomed = true
    this.mostChars = relayMessageBound(limits.checkpoint)
    this.delay = FIRST_WAIT_MS
    this.cancelDialLimit?.()
    this.cancelDialLimit = null
    for (const [room, { from, settled }] of this.rooms) {
      if (settled === undefined) this.write({ type: 'follow', room, ...from() })
      else void this.followSettled(room, settled)
    }
    for (const waiting of this.outbox.values()) if (!this.settling.has(waiting.message.room)) this.ask(waiting)
    this.options.up?.(limits)
  }

  /**
   * Follows `room` on the line that stands once `settled` says that what the lines before it brought was taken in, then
   * sends the room's requests. A follow that named numbers from the middle of that would have the relay send again what
   * is on its way in, or, on a relay put back to an older copy, leave out what took the same numbers.
   */
  private async followSettled(room: PublicKeyHex, settled: () => Promise<void>): Promise<void> {
    const { socket } = this
    this.settling.add(room)
    await settled()
    // A line that dropped meanwhile leaves the room to the next one's welcome.
    if (this.socket !== socket) return
    this.settling.delete(room)
    const following = this.rooms.get(room)
    if (following !== undefined) this.write({ type: 'follow', room, ...following.from() })
    for (const waiting of this.outbox.values()) if (waiting.message.room === room) this.ask(waiting)
  }

  private settle(id: number, answer: RelayAnswer): void {
    const waiting = this.outbox.get(id)
    if (waiting === undefined) return
    this.outbox.delete(id)
    waiting.cancelLimit?.()
    this.unanswered = 0
    waiting.settle(answer)
  }

  /** Writes a request on the line that stands, and gives that line up if no answer comes within the limit. */
  private ask(waiting: Waiting): void {
    if (this.socket === null) return
    this.startLimit(waiting)
    this.write(waiting.message)
  }

  private startLimit(waiting: Waiting): void {
    const socket = this.socket
    waiting.cancelLimit?.()
    waiting.cancelLimit = this.limit(REQUEST_LIMIT_MS * 2 ** Math.min(this.unanswered, LIMIT_DOUBLINGS), () => {
      this.unanswered += 1
      if (socket !== null) this.dropped(socket)
    })
  }

  private write(message: RelayClientMessage): void {
    const socket = this.socket
    try {
      for (const frame of relayFrames(JSON.stringify(message))) socket?.send(frame)
    } catch {
      // why: a socket that closed under the write drops the line, and the outbox sends the request again.
      if (this.socket !== null) this.dropped(this.socket)
    }
  }

  /**
   * Follows `room` from the numbers `from` answers, now when the line is up
   * and again after every welcome. A room followed already is asked again
   * from its numbers: how a request to join learns of its grant. After a welcome the follow
   * waits for `settled`, and the room's requests wait behind it.
   */
  follow(room: PublicKeyHex, from: () => Heard, settled?: () => Promise<void>): void {
    this.rooms.set(room, { from, ...(settled === undefined ? {} : { settled }) })
    if (this.welcomed && !this.settling.has(room)) this.write({ type: 'follow', room, ...from() })
  }

  /** Stops following `room` at the next welcome. The relay keeps this line's follow until it drops. */
  unfollow(room: PublicKeyHex): void {
    this.rooms.delete(room)
  }

  /** Sends a request and answers with the relay's `ack` or `error`. It waits through a line that is down. */
  request(message: RelayRequest): Promise<RelayAnswer> {
    if (this.stopped) return Promise.resolve({ ok: false, code: 'closed' })
    const id = this.nextId++
    const full = { ...message, id }
    return new Promise((settle) => {
      const waiting: Waiting = { message: full, settle }
      this.outbox.set(id, waiting)
      if (!this.welcomed) this.hurry()
      else if (!this.settling.has(message.room)) this.ask(waiting)
    })
  }

  /** Sends presence, which is never stored and never sent again (D18): dropped when the line is down. */
  presence(room: PublicKeyHex, epoch: number, bytes: string): void {
    if (this.welcomed) this.write({ type: 'presence', room, epoch, bytes })
  }

  /** Dials now when the line only waits, since someone asks whether the relay answers. A dial or a line that stands is left to go on. */
  dialNow(): void {
    if (this.cancelWait === null) return
    this.cancelWait()
    this.connect()
  }

  /**
   * Dials at once, on the system's word that this computer woke or has a
   * network again. A wait is cut, and a dial or a line that stands, which may
   * have died unheard meanwhile, gives way to a new one. The waits start over
   * at 1 s, since a network just back may refuse the first try.
   */
  wake(): void {
    // A line never started, or stopped, has neither a socket nor a wait.
    if (this.socket === null && this.cancelWait === null) return
    this.cancelWait?.()
    this.delay = FIRST_WAIT_MS
    if (this.socket !== null) this.letGo(this.socket)
    this.connect()
  }

  /** Closes the line for good. Every request still waiting answers `closed`. */
  stop(): void {
    this.stopped = true
    this.cancelWait?.()
    this.cancelWait = null
    this.endLimits()
    const socket = this.socket
    this.socket = null
    this.welcomed = false
    if (socket !== null) {
      socket.onmessage = socket.onclose = socket.onerror = socket.onopen = null
      try {
        socket.close()
      } catch {
        // why: a socket that already closed has nothing left to close.
      }
    }
    for (const id of [...this.outbox.keys()]) this.settle(id, { ok: false, code: 'closed' })
  }

  /** Drops the line as a network that went away does, for a test: it is dialled again after the wait. */
  drop(): void {
    if (this.socket !== null) this.dropped(this.socket)
  }
}

/** This computer's line to the relay at `options.url`. */
export function relayClient(options: RelayClientOptions): RelayClient {
  return new RelayClient(options)
}

/**
 * Whether the relay welcomes this computer within `ms`: at once when `client`'s line is up. `welcomed` holds who waits
 * for the welcome, which the line's owner calls as it comes up, and as it finds that no version is shared.
 */
export function welcomedWithin(client: RelayClient, welcomed: Set<() => void>, wait: Wait, ms: number): Promise<boolean> {
  client.start()
  if (client.online) return Promise.resolve(true)
  client.dialNow()
  return new Promise((resolve) => {
    const done = (answer: boolean): void => {
      welcomed.delete(then)
      cancel()
      resolve(answer)
    }
    const then = (): void => {
      done(client.online)
    }
    welcomed.add(then)
    const cancel = wait(ms, () => {
      done(client.online)
    })
  })
}

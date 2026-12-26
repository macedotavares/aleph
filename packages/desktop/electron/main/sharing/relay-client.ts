// This computer's line to one relay (docs/plans/shared-node-live.md, D17,
// D36; the protocol is `@aleph/shared`'s `types/relay.ts`): one WebSocket for
// each relay address, whatever number of rooms it follows there.
//
//   the hello      the relay's challenge is signed by this device and sent
//                  back; nothing else is sent before the relay's welcome.
//   the follows    each room is followed again after every welcome, from the
//                  numbers its owner holds then, so nothing is asked twice
//                  and nothing is missed.
//   the outbox     a request waits there until its answer. Whatever has no
//                  answer when the line drops is sent again, in order, after
//                  the next welcome: a record sent twice is taken twice and
//                  reads the same (Loro's updates apply once).
//   the wait       a line that drops is dialled again after a wait that
//                  doubles from 1 s to 30 s, and starts over at 1 s once a
//                  relay welcomes this device.
//
// What the relay says is data from outside: a message that isn't the
// protocol's shape is dropped. Nothing here writes a log: a request to join
// rides this line, and its link is a secret.

import {
  relayServerMessageProblems,
  type PublicKeyHex,
  type RelayClientMessage,
  type RelayErrorCode,
  type RelayHello,
  type RelayLimits,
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

/** The relay's answer to a request. `closed` is this line's own: it was stopped before the relay answered. */
export type RelayAnswer = { ok: true; n: number } | { ok: false; code: RelayErrorCode | 'closed' }

/** A message the relay sends a follower: everything but the hello's two and a request's answer. */
export type RelayEvent = Exclude<RelayServerMessage, { type: 'challenge' | 'welcome' | 'ack' }>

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
  dial?: Dial
  wait?: Wait
}

export const FIRST_WAIT_MS = 1000
export const LONGEST_WAIT_MS = 30_000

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
const timer: Wait = (ms, then) => {
  const handle = setTimeout(then, ms)
  return () => {
    clearTimeout(handle)
  }
}

interface Waiting {
  message: RelayRequest & { id: number }
  settle: (answer: RelayAnswer) => void
}

export class RelayClient {
  private socket: RelaySocket | null = null
  private welcomed = false
  private stopped = false
  private delay = FIRST_WAIT_MS
  private cancelWait: (() => void) | null = null
  private nextId = 1
  /** Each followed room, with the numbers to follow it from. */
  private readonly rooms = new Map<PublicKeyHex, () => { control: number; record: number }>()
  /** The requests with no answer yet, in the order made. */
  private readonly outbox = new Map<number, Waiting>()
  private readonly dial: Dial
  private readonly wait: Wait

  constructor(private readonly options: RelayClientOptions) {
    this.dial = options.dial ?? webSocket
    this.wait = options.wait ?? timer
  }

  /** Whether the relay welcomed this device on the line that stands. */
  get online(): boolean {
    return this.welcomed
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
      if (this.socket === socket) this.heard(event.data)
    }
    socket.onclose = () => {
      this.dropped(socket)
    }
    socket.onerror = () => {
      this.dropped(socket)
    }
  }

  private retry(): void {
    if (this.stopped || this.cancelWait !== null) return
    const delay = this.delay
    this.delay = Math.min(this.delay * 2, LONGEST_WAIT_MS)
    this.cancelWait = this.wait(delay, () => {
      this.connect()
    })
  }

  private dropped(socket: RelaySocket): void {
    if (this.socket !== socket) return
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
    this.retry()
  }

  private heard(data: unknown): void {
    let message: unknown
    try {
      message = JSON.parse(typeof data === 'string' ? data : Buffer.from(data as ArrayBuffer).toString('utf8'))
    } catch {
      // why: a frame that is no JSON is no message of the protocol; it is dropped.
      return
    }
    if (relayServerMessageProblems(message).length > 0) return
    const event = message as RelayServerMessage
    if (event.type === 'challenge') void this.answer(event.challenge)
    else if (event.type === 'welcome') this.welcome(event.limits)
    else if (event.type === 'ack') this.settle(event.id, { ok: true, n: event.n })
    else if (event.type === 'error' && event.id !== undefined) this.settle(event.id, { ok: false, code: event.code })
    else this.options.on(event)
  }

  private async answer(challenge: string): Promise<void> {
    const socket = this.socket
    let hello: RelayHello | null = null
    try {
      hello = await this.options.hello(challenge)
    } catch {
      // why: a key store that can't sign now leaves no hello; the line is dropped and dialled again after the wait.
    }
    if (socket === null || this.socket !== socket) return
    if (hello === null) this.dropped(socket)
    else this.write({ type: 'hello', hello })
  }

  private welcome(limits: RelayLimits): void {
    this.welcomed = true
    this.delay = FIRST_WAIT_MS
    for (const [room, from] of this.rooms) this.write({ type: 'follow', room, ...from() })
    for (const waiting of this.outbox.values()) this.write(waiting.message)
    this.options.up?.(limits)
  }

  private settle(id: number, answer: RelayAnswer): void {
    const waiting = this.outbox.get(id)
    if (waiting === undefined) return
    this.outbox.delete(id)
    waiting.settle(answer)
  }

  private write(message: RelayClientMessage): void {
    try {
      this.socket?.send(JSON.stringify(message))
    } catch {
      // why: a socket that closed under the write drops the line, and the outbox sends the request again.
      if (this.socket !== null) this.dropped(this.socket)
    }
  }

  /**
   * Follows `room` from the numbers `from` answers, now when the line is up
   * and again after every welcome. A room followed already is asked again
   * from its numbers: how a request to join learns of its grant.
   */
  follow(room: PublicKeyHex, from: () => { control: number; record: number }): void {
    this.rooms.set(room, from)
    if (this.welcomed) this.write({ type: 'follow', room, ...from() })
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
      this.outbox.set(id, { message: full, settle })
      if (this.welcomed) this.write(full)
    })
  }

  /** Sends presence, which is never stored and never sent again (D18): dropped when the line is down. */
  presence(room: PublicKeyHex, epoch: number, bytes: string): void {
    if (this.welcomed) this.write({ type: 'presence', room, epoch, bytes })
  }

  /** Closes the line for good. Every request still waiting answers `closed`. */
  stop(): void {
    this.stopped = true
    this.cancelWait?.()
    this.cancelWait = null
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

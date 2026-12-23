// The shared node's relay, as this computer speaks to it (the multiplayer
// spike, docs/plans/multiplayer-spike.md D10 and D12): `POST /relay/<room>`
// sends one update, and `GET /relay/<room>?after=<n>` answers the record after
// n with its number in `x-relay-seq`, or 204 after holding the request 25 s.
//
// Through `node:http`, never Chromium's network: in an ad-hoc packaged build
// a request there waits behind a Keychain prompt a hidden window never shows.
// Sends go one at a time. A send that fails sets a flag, and every second the
// client sends what `whole()` returns then, the whole document, which holds
// every update that failed or waited. The listener asks for the record after
// the last one it heard, forever, waiting a second after an error. A request
// on a kept-alive socket the relay closed while it idled is tried again at
// once, as Node's documentation advises (`reusedSocket`).

import { Agent, request, type ClientRequest, type IncomingMessage } from 'node:http'

/** How long the client waits after a failure before trying again. */
const RETRY_MS = 1000
/** A send the relay never answers is dropped after this. */
const SEND_TIMEOUT_MS = 10_000
/** A held request the relay never answers is dropped after this: the relay holds one 25 s. */
const LISTEN_TIMEOUT_MS = 40_000

export interface RelayClientOptions {
  /** The relay's address, `http://host:port`; the routes are under `/relay`. */
  url: string
  room: string
  /** The last record already taken: the listener asks for the next. */
  after: number
  /** A record of the room, another copy's update or this one's own. */
  onUpdate: (update: Uint8Array) => void
  /** The record just handed to `onUpdate` was taken: its number, to start from at the next open. */
  onSeq: (seq: number) => void
  /** The whole document as one update, sent after a failed send. */
  whole: () => Uint8Array
}

export interface RelayClient {
  send(update: Uint8Array): void
  stop(): void
}

interface Answer {
  status: number
  headers: IncomingMessage['headers']
  body: Buffer
}

const pause = (ms: number, timers: Set<NodeJS.Timeout>) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      resolve()
    }, ms)
    timers.add(timer)
  })

class Link implements RelayClient {
  private readonly base: string
  private readonly agent = new Agent({ keepAlive: true })
  private readonly open = new Set<ClientRequest>()
  private readonly timers = new Set<NodeJS.Timeout>()
  private stopped = false
  private after: number
  /** Updates waiting for the send ahead of them. */
  private readonly queue: Uint8Array[] = []
  private sending = false
  /** A send failed: the next one sends the whole document. */
  private owed = false

  constructor(private readonly options: RelayClientOptions) {
    this.base = `${options.url.replace(/\/+$/, '')}/relay/${encodeURIComponent(options.room)}`
    this.after = options.after
    void this.listen()
  }

  send(update: Uint8Array): void {
    // While a failed send is owed, the next try sends the whole document, which holds this one.
    if (this.stopped || this.owed) return
    this.queue.push(update)
    void this.pump()
  }

  stop(): void {
    this.stopped = true
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
    for (const req of this.open) req.destroy()
    this.open.clear()
    this.agent.destroy()
  }

  /** Whether the client still runs: a method, so a check after an `await` reads it anew. */
  private live(): boolean {
    return !this.stopped
  }

  /** One request, tried again at once when a kept-alive socket was closed under it. */
  private call(method: 'GET' | 'POST', url: string, body: Uint8Array | null, timeout: number, again = true): Promise<Answer> {
    return new Promise((resolve, reject) => {
      const headers: Record<string, string | number> = body === null ? {} : { 'content-type': 'application/octet-stream', 'content-length': body.byteLength }
      const req = request(url, { method, agent: this.agent, headers }, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          this.open.delete(req)
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) })
        })
        res.on('error', (err) => {
          this.open.delete(req)
          reject(err)
        })
      })
      this.open.add(req)
      req.setTimeout(timeout, () => req.destroy(new Error('the relay did not answer')))
      req.on('error', (err: NodeJS.ErrnoException) => {
        this.open.delete(req)
        if (again && this.live() && req.reusedSocket && err.code === 'ECONNRESET') this.call(method, url, body, timeout, false).then(resolve, reject)
        else reject(err)
      })
      req.end(body === null ? undefined : Buffer.from(body.buffer, body.byteOffset, body.byteLength))
    })
  }

  private async post(update: Uint8Array): Promise<boolean> {
    try {
      return (await this.call('POST', this.base, update, SEND_TIMEOUT_MS)).status === 200
    } catch {
      // why: a relay out of reach is the case the flag covers; the whole document goes at the next try.
      return false
    }
  }

  /** The sends, one at a time; after a failure, the whole document every second until one goes. */
  private async pump(): Promise<void> {
    if (this.sending) return
    this.sending = true
    try {
      for (let next = this.next(); next !== undefined && this.live(); next = this.next()) {
        if (await this.post(next)) {
          this.owed = false
          continue
        }
        this.owed = true
        void pause(RETRY_MS, this.timers).then(() => this.pump())
        break
      }
    } finally {
      this.sending = false
    }
  }

  private next(): Uint8Array | undefined {
    if (!this.owed) return this.queue.shift()
    this.queue.length = 0
    return this.options.whole()
  }

  /** The record after the last one taken, asked for forever. */
  private async listen(): Promise<void> {
    while (this.live()) {
      try {
        await this.listenOnce()
      } catch (err) {
        // why: the relay out of reach, or a record that didn't take; asked again in a second, from the last record taken.
        if (!this.live()) return
        console.error('[shared] the relay:', err instanceof Error ? err.message : err)
        await pause(RETRY_MS, this.timers)
      }
    }
  }

  private async listenOnce(): Promise<void> {
    const answer = await this.call('GET', `${this.base}?after=${this.after}`, null, LISTEN_TIMEOUT_MS)
    if (!this.live() || answer.status === 204) return
    if (answer.status !== 200) throw new Error(`the relay answered ${answer.status}`)
    const seq = Number(answer.headers['x-relay-seq'])
    if (!Number.isInteger(seq) || seq <= this.after) throw new Error(`the relay answered record ${String(answer.headers['x-relay-seq'])} after ${this.after}`)
    this.options.onUpdate(new Uint8Array(answer.body))
    this.after = seq
    this.options.onSeq(seq)
  }
}

/** A client of the relay's room, listening from `after` at once. */
export function relayClient(options: RelayClientOptions): RelayClient {
  return new Link(options)
}

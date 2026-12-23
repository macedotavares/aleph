// The relay's client (the multiplayer spike, docs/plans/multiplayer-spike.md
// step 4), against a relay made in the test that speaks as packages/api's
// does: records come back in order with their numbers, a held request
// answers when a record arrives, a send that fails is made good by the whole
// document once the relay answers again, and the client asks again after an
// error from the last record it took.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { relayClient, type RelayClient } from './shared-relay-client.js'
import { waitUntil } from '../../test-support/session-waits.js'

/** A relay in memory: one room's records, and the held requests waiting for the next. */
class FakeRelay {
  readonly records: Buffer[] = []
  /** Answers 503 to every request while true. */
  down = false
  private readonly held: Array<{ after: number; res: ServerResponse }> = []
  private server: Server | null = null
  url = ''

  async start(port = 0): Promise<void> {
    const server = createServer((req, res) => {
      this.answer(req, res)
    })
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
    this.server = server
    this.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }

  async stop(): Promise<void> {
    for (const h of this.held.splice(0)) h.res.destroy()
    const server = this.server
    this.server = null
    if (server === null) return
    server.closeAllConnections()
    await new Promise<void>((resolve) =>
      server.close(() => {
        resolve()
      }),
    )
  }

  private answer(req: IncomingMessage, res: ServerResponse): void {
    if (this.down) {
      req.resume()
      res.writeHead(503).end()
      return
    }
    const url = new URL(req.url ?? '/', 'http://relay')
    if (url.pathname !== '/relay/room-1') {
      res.writeHead(400).end()
      return
    }
    if (req.method === 'POST') {
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => chunks.push(c))
      req.on('end', () => {
        this.records.push(Buffer.concat(chunks))
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ seq: this.records.length }))
        for (const h of this.held.splice(0)) this.give(h.after, h.res)
      })
      return
    }
    const after = Number(url.searchParams.get('after'))
    if (after < this.records.length) this.give(after, res)
    else this.held.push({ after, res })
  }

  private give(after: number, res: ServerResponse): void {
    const record = this.records[after]
    if (record === undefined) {
      this.held.push({ after, res })
      return
    }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-relay-seq': String(after + 1) }).end(record)
  }
}

const bytes = (...xs: number[]) => new Uint8Array(xs)

let relay: FakeRelay | null = null
let client: RelayClient | null = null
afterEach(async () => {
  client?.stop()
  client = null
  await relay?.stop()
  relay = null
  vi.restoreAllMocks()
})

describe('the relay client', () => {
  it('hears every record from the one after `after`, in order, and its sends come back as records', async () => {
    relay = new FakeRelay()
    await relay.start()
    relay.records.push(Buffer.from([1]), Buffer.from([2]))
    const heard: number[][] = []
    const seqs: number[] = []
    client = relayClient({
      url: relay.url,
      room: 'room-1',
      after: 1,
      onUpdate: (u) => heard.push([...u]),
      onSeq: (s) => seqs.push(s),
      whole: () => bytes(9),
    })
    await waitUntil(() => heard.length === 1)
    expect(heard).toEqual([[2]])
    client.send(bytes(3, 3))
    client.send(bytes(4))
    await waitUntil(() => heard.length === 3)
    expect(heard).toEqual([[2], [3, 3], [4]])
    expect(seqs).toEqual([2, 3, 4])
  })

  it('sends the whole document after a failed send, once the relay answers again', async () => {
    relay = new FakeRelay()
    await relay.start()
    relay.down = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let whole = bytes(7)
    client = relayClient({ url: relay.url, room: 'room-1', after: 0, onUpdate: () => {}, onSeq: () => {}, whole: () => whole })
    client.send(bytes(1))
    client.send(bytes(2))
    await new Promise((resolve) => setTimeout(resolve, 100))
    whole = bytes(7, 8)
    relay.down = false
    await waitUntil(() => relay !== null && relay.records.length > 0, 5000)
    expect(relay.records.map((r) => [...r])).toEqual([[7, 8]])
    client.send(bytes(5))
    await waitUntil(() => relay !== null && relay.records.length === 2, 5000)
    expect([...(relay.records[1] ?? [])]).toEqual([5])
  })

  it('asks again after the relay went away, from the last record it took', async () => {
    relay = new FakeRelay()
    await relay.start()
    const port = Number(new URL(relay.url).port)
    relay.records.push(Buffer.from([1]))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const heard: number[][] = []
    client = relayClient({ url: relay.url, room: 'room-1', after: 0, onUpdate: (u) => heard.push([...u]), onSeq: () => {}, whole: () => bytes() })
    await waitUntil(() => heard.length === 1)
    await relay.stop()
    relay = new FakeRelay()
    relay.records.push(Buffer.from([1]), Buffer.from([2]))
    await relay.start(port)
    await waitUntil(() => heard.length === 2, 5000)
    expect(heard).toEqual([[1], [2]])
  })
})

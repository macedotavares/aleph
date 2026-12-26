// The line's frames on the relay's side (docs/formats/shared-node.md, The line
// to a relay): `ping`, a long message sent in parts and put together, and what
// is held of one that stops coming. Over real sockets. Every value is invented.

import { relayFrames, RELAY_FRAME_BYTES, type RelayClientMessage } from '@aleph/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { PART_HOLD_MS } from './session.js'
import { anaDesktop, tripPlan } from './test-support/parties.js'
import { connect, nextId, openOf, recordOf, startTestRelay, type Client, type TestRelay } from './test-support/relay.js'

const room = tripPlan.key
let relay: TestRelay
const clients: Client[] = []
/** The timers the relay holds a half-received message on. */
let holds: Array<{ ms: number; then: () => void; cancelled: boolean }> = []

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  await relay.close()
  holds = []
})

async function start(env: Record<string, string> = {}): Promise<Client> {
  relay = await startTestRelay({
    env,
    wait: (ms, then) => {
      const hold = { ms, then, cancelled: false }
      holds.push(hold)
      return () => {
        hold.cancelled = true
      }
    },
  })
  const ana = await connect(relay, anaDesktop)
  clients.push(ana)
  expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'ack', n: 1 })
  return ana
}

/** A checkpoint of 2 MiB, which goes as three parts. */
const checkpoint = (): [RelayClientMessage, RelayClientMessage, RelayClientMessage] =>
  relayFrames(JSON.stringify(recordOf(anaDesktop, new Uint8Array(2 * 1024 * 1024).fill(1), 0))).map((frame) => JSON.parse(frame) as RelayClientMessage) as [
    RelayClientMessage,
    RelayClientMessage,
    RelayClientMessage,
  ]

describe('a relay’s line', () => {
  it('answers a ping with a pong', async () => {
    const ana = await start()
    ana.send({ type: 'ping' })
    expect(await ana.next('pong')).toEqual({ type: 'pong' })
  })

  it('takes a record sent in parts, acknowledging each, and stores it whole', async () => {
    const ana = await start()
    const parts = checkpoint()
    expect(parts).toHaveLength(3)
    for (const part of parts) ana.send(part)
    for (let n = 0; n < 3; n++) expect(await ana.next('part-ack')).toEqual({ type: 'part-ack', n })
    expect(await ana.next('ack')).toMatchObject({ n: 1 })
    expect(relay.store.checkpoint(room)?.sealed.length).toBe(2 * 1024 * 1024 + 28)
    // Nothing is held once it is whole.
    expect(holds.filter((hold) => !hold.cancelled)).toEqual([])
  })

  it('drops a half-received record 60 s after its last part, and takes it sent again whole', async () => {
    const ana = await start()
    const [first, ...rest] = checkpoint()
    ana.send(first)
    expect(await ana.next('part-ack')).toMatchObject({ n: 0 })
    const held = holds.filter((hold) => !hold.cancelled)
    expect(held.map((hold) => hold.ms)).toEqual([PART_HOLD_MS])
    expect(PART_HOLD_MS).toBe(60_000)
    held[0]?.then()
    for (const part of rest) ana.send(part)
    expect(await ana.drain()).toEqual([])
    expect(relay.store.checkpoint(room)).toBeUndefined()
    for (const part of checkpoint()) ana.send(part)
    expect(await ana.next('ack')).toMatchObject({ n: 1 })
  })

  it('takes no frame over 1 MiB, and no message in parts longer than its checkpoints', async () => {
    const ana = await start({ ALEPH_RELAY_MAX_CHECKPOINT_BYTES: '1000' })
    ana.send({ type: 'part', n: 0, of: 2, data: 'a'.repeat(100_000) })
    expect(await ana.closed).toBe(1009)
    // A bare socket, as a device that doesn't cut its messages would send one.
    const raw = new WebSocket(relay.address)
    await new Promise((done) => {
      raw.addEventListener('open', done)
    })
    const closed = new Promise<number>((done) => {
      raw.addEventListener('close', (event) => {
        done(event.code)
      })
    })
    raw.send('a'.repeat(RELAY_FRAME_BYTES + 1))
    expect(await closed).toBe(1009)
  })

  it('reads no part before the hello, and no part inside a part', async () => {
    const ana = await start()
    const stranger = await connect(relay, anaDesktop, false)
    clients.push(stranger)
    stranger.send({ type: 'part', n: 0, of: 1, data: '{"type":"ping"}' })
    expect(await stranger.next('error')).toMatchObject({ code: 'no-hello' })
    const inner = JSON.stringify({ type: 'part', n: 0, of: 2, data: 'x' })
    ana.send({ type: 'part', n: 0, of: 1, data: inner })
    expect(await ana.next('error')).toMatchObject({ code: 'malformed' })
  })
})

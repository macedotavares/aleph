// Each of the relay's limits refuses with its own code (docs/plans/shared-node.md, SN1 step 4),
// over real sockets, with the limits narrowed by the operator's variables. Every value is
// invented.

import { afterEach, describe, expect, it } from 'vitest'
import { anaDesktop, bea, beaLaptop, cai, caiLaptop, garden, tripPlan } from './test-support/parties.js'
import { connect, grantOf, knockOf, nextId, openOf, recordOf, startTestRelay, type Client, type TestRelay } from './test-support/relay.js'

const room = tripPlan.key
let relay: TestRelay
const clients: Client[] = []

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  await relay.close()
})

/** A relay held to `env`'s limits, and Ana's desktop with her room open. */
async function anaWithRoom(env: Record<string, string>): Promise<Client> {
  relay = await startTestRelay({ env })
  const ana = await connect(relay, anaDesktop)
  clients.push(ana)
  expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'ack', n: 1 })
  return ana
}
const filled = (size: number): Uint8Array => new Uint8Array(size).fill(1)

describe('the relay’s limits', () => {
  it('refuse a record over its size', async () => {
    const ana = await anaWithRoom({ ALEPH_RELAY_MAX_RECORD_BYTES: '100' })
    expect(await ana.ask(recordOf(anaDesktop, filled(60)))).toMatchObject({ type: 'ack', n: 1 })
    expect(await ana.ask(recordOf(anaDesktop, filled(200)))).toMatchObject({ type: 'error', code: 'record-too-large', room })
  })

  it('refuse a checkpoint over its size', async () => {
    const ana = await anaWithRoom({ ALEPH_RELAY_MAX_CHECKPOINT_BYTES: '200' })
    expect(await ana.ask(recordOf(anaDesktop, filled(300), 0))).toMatchObject({ type: 'error', code: 'checkpoint-too-large' })
    expect(await ana.ask(recordOf(anaDesktop, filled(100), 0))).toMatchObject({ type: 'ack', n: 1 })
  })

  it('refuse what would take a room past its bytes', async () => {
    const ana = await anaWithRoom({ ALEPH_RELAY_MAX_ROOM_BYTES: '4000' })
    const answers = []
    for (let i = 0; i < 8; i++) answers.push(await ana.ask(recordOf(anaDesktop, filled(400))))
    expect(answers.at(-1)).toMatchObject({ type: 'error', code: 'room-full' })
    expect(relay.store.room(room)?.bytes).toBeLessThanOrEqual(4000)
    // A checkpoint that covers every record frees what they held.
    const records = relay.store.room(room)?.records ?? 0
    expect(await ana.ask(recordOf(anaDesktop, filled(400), records))).toMatchObject({ type: 'ack' })
  })

  it('refuse a grant past the room’s members', async () => {
    const ana = await anaWithRoom({ ALEPH_RELAY_MAX_MEMBERS: '2' })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(bea.key, 'edit') })).toMatchObject({ type: 'ack', n: 2 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(cai.key, 'view', 6) })).toMatchObject({
      type: 'error',
      code: 'too-many-members',
    })
    // A grant that changes a member's role adds no member.
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(bea.key, 'view', 7) })).toMatchObject({ type: 'ack', n: 3 })
  })

  it('refuse a knock over its size, and a knock past the room’s waiting ones', async () => {
    await anaWithRoom({ ALEPH_RELAY_MAX_KNOCK_BYTES: '1980', ALEPH_RELAY_MAX_KNOCKS: '1' })
    const beas = await connect(relay, beaLaptop)
    const cais = await connect(relay, caiLaptop)
    clients.push(beas, cais)
    expect(await beas.ask(knockOf(beaLaptop, 'B'))).toMatchObject({ type: 'ack', n: 1 })
    expect(await cais.ask(knockOf(caiLaptop, 'Cai Rocha'.repeat(7)))).toMatchObject({ type: 'error', code: 'knock-too-large' })
    expect(await cais.ask(knockOf(caiLaptop, 'C'))).toMatchObject({ type: 'error', code: 'too-many-knocks' })
  })

  it('refuse a room past an owner’s rooms', async () => {
    const ana = await anaWithRoom({ ALEPH_RELAY_MAX_ROOMS: '1' })
    expect(await ana.ask({ type: 'open', id: nextId(), room: garden.key, control: openOf(garden) })).toMatchObject({
      type: 'error',
      code: 'too-many-rooms',
    })
  })
})

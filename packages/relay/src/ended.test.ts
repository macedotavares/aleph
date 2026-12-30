// What a device hears at the end of a catch-up, and what a former member's device hears when
// it asks to follow again (docs/plans/shared-node.md, SN4 step 3): the relay says `caught-up`
// once it has sent everything it stored, so a device judges where its person stands only then,
// and it hands someone who was removed, or who left, the signed document that says so, since a
// device believes the room's key and never the relay's refusal alone. Every value is invented.

import { makeEpoch, makeMemberLeave, makeMemberRemoval } from '@aleph/identity'
import { afterEach, describe, expect, it } from 'vitest'
import { anaDesktop, bea as beaPerson, beaLaptop, caiLaptop, tripPlan } from './test-support/parties.js'
import { AT, connect, grantOf, nextId, openOf, recordOf, startTestRelay, type Client, type TestRelay } from './test-support/relay.js'

const room = tripPlan.key
let relay: TestRelay
const clients: Client[] = []

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  await relay.close()
})

async function device(as?: Parameters<typeof connect>[1]): Promise<Client> {
  const client = await connect(relay, as)
  clients.push(client)
  return client
}

/** Ana's room with Bea in it as an editor, and one record of Ana's. */
async function roomWithBea(): Promise<Client> {
  relay = await startTestRelay()
  const ana = await device()
  expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'ack', n: 1 })
  expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaPerson.key, 'edit') })).toMatchObject({ type: 'ack', n: 2 })
  expect(await ana.ask(recordOf(anaDesktop, new TextEncoder().encode('Book the ferry')))).toMatchObject({ type: 'ack', n: 1 })
  return ana
}

const removalOf = (minutes: number) => makeMemberRemoval(tripPlan.seed, { person: beaPerson.key, at: AT + minutes * 60_000 })

describe('the end of a catch-up', () => {
  it('is said once, after the control documents and the records the room holds', async () => {
    await roomWithBea()
    const bea = await device(beaLaptop)
    bea.send({ type: 'follow', room, control: 0, record: 0 })
    const heard = (await bea.drain()).map((m) => m.type)
    expect(heard).toEqual(['control', 'control', 'record', 'caught-up', 'needs-wrap'])
  })

  it('is said to a device that lacks nothing', async () => {
    await roomWithBea()
    const bea = await device(beaLaptop)
    bea.send({ type: 'follow', room, control: 2, record: 1 })
    expect(await bea.next('caught-up')).toEqual({ type: 'caught-up', room })
  })
})

describe('a former member who asks to follow', () => {
  it('is handed the removal the room’s key signed about them, with its number, and then refused', async () => {
    const ana = await roomWithBea()
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removalOf(10) })).toMatchObject({ type: 'ack', n: 3 })
    const bea = await device(beaLaptop)
    bea.send({ type: 'follow', room, control: 2, record: 1 })
    const heard = await bea.drain()
    expect(heard.map((m) => m.type)).toEqual(['control', 'error'])
    expect(heard[0]).toMatchObject({ type: 'control', room, n: 3, control: { purpose: 'member-removal', subject: beaPerson.key } })
    expect(heard[1]).toMatchObject({ type: 'error', code: 'not-allowed', room })
  })

  it('is handed their own leave, and nothing the room said of anyone else', async () => {
    const ana = await roomWithBea()
    const bea = await device(beaLaptop)
    bea.send({ type: 'follow', room, control: 2, record: 1 })
    await bea.next('caught-up')
    const leave = makeMemberLeave({ room, at: AT + 10 * 60_000 }, beaLaptop.seed, beaLaptop.proof)
    expect(await bea.ask({ type: 'put-control', id: nextId(), room, control: leave })).toMatchObject({ type: 'ack', n: 3 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(caiLaptop.person, 'view', 12) })).toMatchObject({ type: 'ack', n: 4 })
    await bea.drain()
    bea.send({ type: 'follow', room, control: 0, record: 0 })
    const heard = await bea.drain()
    expect(heard.map((m) => m.type)).toEqual(['control', 'error'])
    expect(heard[0]).toMatchObject({ n: 3, control: { leave: { person: beaPerson.key } } })
  })

  it('is handed none again that it says it holds, and a stranger is handed none at all', async () => {
    const ana = await roomWithBea()
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removalOf(10) })).toMatchObject({ type: 'ack', n: 3 })
    const bea = await device(beaLaptop)
    bea.send({ type: 'follow', room, control: 3, record: 1 })
    expect((await bea.drain()).map((m) => m.type)).toEqual(['error'])
    const cai = await device(caiLaptop)
    cai.send({ type: 'follow', room, control: 0, record: 0 })
    expect((await cai.drain()).map((m) => m.type)).toEqual(['error'])
  })
})

describe('a new epoch', () => {
  it('is the one after the room’s own: a second of the same number, and one that skips ahead, are refused', async () => {
    const ana = await roomWithBea()
    const epoch = (n: number) => ({ type: 'put-control' as const, id: nextId(), room, control: makeEpoch(tripPlan.seed, { epoch: n, at: AT + 10 * 60_000 }) })
    expect(await ana.ask(epoch(2))).toMatchObject({ type: 'error', code: 'stale-epoch' })
    expect(await ana.ask(epoch(1))).toMatchObject({ type: 'ack', n: 3 })
    expect(await ana.ask(epoch(1))).toMatchObject({ type: 'error', code: 'stale-epoch' })
    expect(await ana.ask(epoch(2))).toMatchObject({ type: 'ack', n: 4 })
  })
})

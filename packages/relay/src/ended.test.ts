// What a former member's device hears when it asks to follow again (docs/plans/shared-node.md,
// SN4 step 3): the relay hands someone who was removed, or who left, the signed document that
// says so, since a device believes the room's key and never the relay's refusal alone, and the
// grants that named them, so it can tell which stay ended (docs/plans/kept-copy.md). And an
// epoch is taken one at a time. Every value is invented.

import { makeEpoch, makeMemberGrant, makeMemberLeave, makeMemberRemoval } from '@aleph/identity'
import type { KeyWrap, RelayServerMessage } from '@aleph/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { anaDesktop, bea as beaPerson, beaLaptop, caiLaptop, tripPlan } from './test-support/parties.js'
import { followOf, AT, connect, epochWrap, grantOf, nextId, openOf, recordOf, startTestRelay, type Client, type TestRelay } from './test-support/relay.js'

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

/** The room's key takes Bea out, as its statement number `seq`. */
const removalOf = (seq: number) => makeMemberRemoval(tripPlan.seed, { person: beaPerson.key, seq, at: AT + seq * 60_000 })

describe('a former member who asks to follow', () => {
  it('is handed the removal the room’s key signed about them, with its number, and then refused', async () => {
    const ana = await roomWithBea()
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removalOf(2) })).toMatchObject({ type: 'ack', n: 3 })
    const bea = await device(beaLaptop)
    bea.send(followOf(2, 1))
    const heard = await bea.drain()
    expect(heard.map((m) => m.type)).toEqual(['control', 'error'])
    expect(heard[0]).toMatchObject({ type: 'control', room, n: 3, control: { purpose: 'member-removal', subject: beaPerson.key } })
    expect(heard[1]).toMatchObject({ type: 'error', code: 'not-allowed', room })
  })

  it('is handed their own leave, and nothing the room said of anyone else', async () => {
    const ana = await roomWithBea()
    const bea = await device(beaLaptop)
    bea.send(followOf(2, 1))
    await bea.next('caught-up')
    const leave = makeMemberLeave({ room, grant: 1, at: AT + 10 * 60_000 }, beaLaptop.seed, beaLaptop.proof)
    expect(await bea.ask({ type: 'put-control', id: nextId(), room, control: leave })).toMatchObject({ type: 'ack', n: 3 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(caiLaptop.person, 'view', 2) })).toMatchObject({ type: 'ack', n: 4 })
    await bea.drain()
    bea.send(followOf(0, 0))
    const heard = await bea.drain()
    expect(heard.map((m) => m.type)).toEqual(['control', 'control', 'error'])
    expect(heard[0]).toMatchObject({ n: 2, control: { purpose: 'member-grant', subject: beaPerson.key } })
    expect(heard[1]).toMatchObject({ n: 3, control: { leave: { person: beaPerson.key } } })
  })

  it('is handed their own grants with the endings, in the log’s order, and no document about anyone else', async () => {
    const ana = await roomWithBea()
    for (const [control, n] of [
      [grantOf(caiLaptop.person, 'view', 2), 3],
      [grantOf(beaPerson.key, 'view', 3), 4],
      [removalOf(4), 5],
    ] as const)
      expect(await ana.ask({ type: 'put-control', id: nextId(), room, control })).toMatchObject({ type: 'ack', n })
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    const heard = await bea.drain()
    expect(heard.map((m) => m.type)).toEqual(['control', 'control', 'control', 'error'])
    expect(heard.slice(0, 3).map((m) => ('n' in m ? m.n : null))).toEqual([2, 4, 5])
    expect(heard.slice(0, 3).every((m) => 'control' in m && (m.control as { subject?: string }).subject === beaPerson.key)).toBe(true)
  })

  it('is handed each of its stays in order: granted, removed, granted again and removed again', async () => {
    const ana = await roomWithBea()
    for (const [control, n] of [
      [removalOf(2), 3],
      [grantOf(beaPerson.key, 'edit', 3), 4],
      [removalOf(4), 5],
    ] as const)
      expect(await ana.ask({ type: 'put-control', id: nextId(), room, control })).toMatchObject({ type: 'ack', n })
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    const heard = await bea.drain()
    expect(heard.map((m) => (m.type === 'control' ? `${String(m.n)} ${(m.control as { purpose: string }).purpose}` : m.type))).toEqual([
      '2 member-grant',
      '3 member-removal',
      '4 member-grant',
      '5 member-removal',
      'error',
    ])
  })

  // A grant that changes a role names the grant it changes (docs/plans/kept-copy.md, step 3, second amendment): Bea's
  // leave of grant 1, stored behind the role change Ana signed before she heard of it, gives that one up too.
  it('is refused after a leave of grant 1 stored behind a grant 2 that changes grant 1', async () => {
    const ana = await roomWithBea()
    const changes = makeMemberGrant(tripPlan.seed, { person: beaPerson.key, role: 'view', seq: 2, at: AT + 2 * 60_000, changes: 1 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: changes })).toMatchObject({ type: 'ack', n: 3 })
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    await bea.next('caught-up')
    const leave = makeMemberLeave({ room, grant: 1, at: AT + 10 * 60_000 }, beaLaptop.seed, beaLaptop.proof)
    expect(await bea.ask({ type: 'put-control', id: nextId(), room, control: leave })).toMatchObject({ type: 'ack', n: 4 })
    await bea.drain()
    bea.send(followOf(0, 0))
    const heard = await bea.drain()
    expect(heard.map((m) => (m.type === 'control' ? `${String(m.n)} ${(m.control as { purpose?: string }).purpose ?? 'member-leave'}` : m.type))).toEqual([
      '2 member-grant',
      '3 member-grant',
      '4 member-leave',
      'error',
    ])
    expect(heard[3]).toMatchObject({ type: 'error', code: 'not-allowed', room })
  })

  it('is handed none again that it says it holds, and a stranger is handed none at all', async () => {
    const ana = await roomWithBea()
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removalOf(2) })).toMatchObject({ type: 'ack', n: 3 })
    const bea = await device(beaLaptop)
    bea.send(followOf(3, 1))
    expect((await bea.drain()).map((m) => m.type)).toEqual(['error'])
    const cai = await device(caiLaptop)
    cai.send(followOf(0, 0))
    // Bea's grant and removal are hers alone: someone the room never named is handed neither.
    expect((await cai.drain()).map((m) => m.type)).toEqual(['error'])
  })
})

describe('a new epoch', () => {
  it('is the one after the room’s own: a second of the same number, and one that skips ahead, are refused', async () => {
    const ana = await roomWithBea()
    let seq = 1
    const epoch = (n: number) => ({
      type: 'put-control' as const,
      id: nextId(),
      room,
      control: makeEpoch(tripPlan.seed, { epoch: n, seq: ++seq, at: AT + 10 * 60_000 }),
      wraps: [epochWrap(n)],
    })
    expect(await ana.ask(epoch(2))).toMatchObject({ type: 'error', code: 'stale-epoch' })
    expect(await ana.ask(epoch(1))).toMatchObject({ type: 'ack', n: 3 })
    expect(await ana.ask(epoch(1))).toMatchObject({ type: 'error', code: 'stale-epoch' })
    expect(await ana.ask(epoch(2))).toMatchObject({ type: 'ack', n: 5 })
  })

  it('goes in with the wraps of its key or not at all, and everyone hears them in the log’s order', async () => {
    const ana = await roomWithBea()
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    await bea.drain()
    const start = (wraps: KeyWrap[]) => ({
      type: 'put-control' as const,
      id: nextId(),
      room,
      control: makeEpoch(tripPlan.seed, { epoch: 1, seq: 2, at: AT }),
      wraps,
    })
    const [forAna, forBea] = [epochWrap(1), epochWrap(1, beaPerson.key)]
    expect(await ana.ask(start([]))).toMatchObject({ type: 'error', code: 'malformed' })
    expect(await ana.ask(start([forAna, epochWrap(2)]))).toMatchObject({ type: 'error', code: 'malformed' })
    expect(await ana.ask(start([forAna, epochWrap(1, beaPerson.key, beaLaptop)]))).toMatchObject({ type: 'error', code: 'bad-document' })
    expect(relay.store.controls(room, 2)).toEqual([])
    const started = start([forAna, forBea])
    expect(await ana.ask(started)).toMatchObject({ type: 'ack', n: 3 })
    const heard = (messages: RelayServerMessage[]) => messages.flatMap((m) => (m.type === 'control' ? [[m.n, m.control.sig]] : []))
    expect(heard(await ana.drain())).toEqual([
      [4, forAna.sig],
      [5, forBea.sig],
    ])
    expect(heard(await bea.drain())).toEqual([
      [3, started.control.sig],
      [4, forAna.sig],
      [5, forBea.sig],
    ])
    // Sent again after a line that dropped before the answer, it is stored once.
    expect(await ana.ask({ ...started, id: nextId() })).toMatchObject({ type: 'ack', n: 3 })
    expect(relay.store.controls(room, 2)).toHaveLength(3)
  })
})

// A relay put back to an older copy of its database (docs/plans/relay-went-back.md, backlog
// #2417): it knows a device that is ahead of it, sends that device the room from its start, and
// takes back the control documents it lost from any member who holds them. Each test copies a
// running relay's file, goes on, and starts a second relay on the copy. Every value is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { makeEpoch, makeMemberAccept, makeMemberRemoval } from '@aleph/identity'
import type { PublicKeyHex, RelayClientMessage, RelayServerMessage, RoomControl } from '@aleph/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { ana as anaPerson, anaDesktop, anaLaptop, bea, beaLaptop, cai, caiLaptop, dan, danLaptop, tripPlan, type Device } from './test-support/parties.js'
import {
  AT,
  connect,
  epochWrap,
  followOf,
  grantOf,
  knockOf,
  nextId,
  openOf,
  recordOf,
  startTestRelay,
  type Client,
  type TestRelay,
} from './test-support/relay.js'

const room = tripPlan.key
const roots: string[] = []
const relays: TestRelay[] = []
const clients: Client[] = []
let relay: TestRelay

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  for (const one of relays.splice(0)) await one.close()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const fileOf = (): string => {
  const root = mkdtempSync(path.join(tmpdir(), 'aleph-relay-'))
  roots.push(root)
  return path.join(root, 'relay.db')
}
async function start(file = fileOf(), env: Record<string, string> = {}): Promise<void> {
  relay = await startTestRelay({ file, env })
  relays.push(relay)
}
async function device(as: Device): Promise<Client> {
  const client = await connect(relay, as)
  clients.push(client)
  return client
}
/** A copy of the relay's file as it is now, and how to put it back: a second relay that runs on it. */
async function copied(): Promise<(env?: Record<string, string>) => Promise<void>> {
  const file = fileOf()
  await relay.store.copyTo(file)
  return (env) => start(file, env)
}

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const put = (control: RoomControl): RelayClientMessage => ({ type: 'put-control', id: nextId(), room, control })
const putBack = (...controls: RoomControl[]): RelayClientMessage => ({ type: 'put-back', id: nextId(), room, controls })
const removalOf = (person: PublicKeyHex, seq: number) => makeMemberRemoval(tripPlan.seed, { person, seq, at: AT + seq * 60_000 })
const epochOf = (epoch: number, seq: number, at = AT) => makeEpoch(tripPlan.seed, { epoch, seq, at })
/** What a follow brought, in order, without the rooms a welcome names and the question who lacks a key. */
const typesOf = (messages: readonly RelayServerMessage[]) =>
  messages.map((message) => message.type).filter((type) => type !== 'needs-wrap' && type !== 'granted')
/** The answer to a request, which the relay must have taken. */
async function taken(client: Client, message: RelayClientMessage): Promise<{ n: number; mark: string | null }> {
  const answer = await client.ask(message)
  if (answer.type !== 'ack') throw new Error(`refused: ${JSON.stringify(answer)}`)
  return answer
}
/** The purposes of the room's log, a device's documents by their member. */
const logged = (): string[] =>
  relay.store.controls(room, 0).map(({ document }) => {
    const control = JSON.parse(new TextDecoder().decode(document)) as { purpose?: string; seq?: number }
    return control.purpose === undefined
      ? (Object.keys(control).find((name) => name !== 'sig' && name !== 'signer') ?? '')
      : `${control.purpose} ${String(control.seq)}`
  })

/** Ana's room with Bea in it, and five records: the log at 2. */
async function roomAt5(): Promise<{ ana: Client; control: string | null; record: string | null }> {
  await start()
  const ana = await device(anaDesktop)
  await taken(ana, { type: 'open', id: nextId(), room, control: openOf() })
  const grant = await taken(ana, put(grantOf(bea.key, 'edit', 1)))
  let last = null as string | null
  for (const text of ['one', 'two', 'three', 'four', 'five']) last = (await taken(ana, recordOf(anaDesktop, bytes(text)))).mark
  return { ana, control: grant.mark, record: last }
}

describe('a device that follows a relay put back to an older copy', () => {
  it('is told so and sent the room from its start, where another’s records took the numbers it heard', async () => {
    const { ana, control } = await roomAt5()
    const putBackNow = await copied()
    await taken(ana, recordOf(anaDesktop, bytes('six')))
    const { mark: record } = await taken(ana, recordOf(anaDesktop, bytes('seven')))
    await putBackNow()
    const atBea = await device(beaLaptop)
    await taken(atBea, recordOf(beaLaptop, bytes('another six')))
    await taken(atBea, recordOf(beaLaptop, bytes('another seven')))
    const again = await device(anaDesktop)
    again.send(followOf(2, 7, room, { control, record }))
    const heard = await again.drain()
    expect(typesOf(heard)).toEqual(['went-back', 'control', 'control', 'caught-up', ...new Array<string>(7).fill('record')])
    expect(heard.find((m) => m.type === 'caught-up')).toMatchObject({ control: { n: 2, mark: control }, record: { n: 7 } })
  })

  it('is told so where it names a control document or a record the room has not reached, with a mark or with none', async () => {
    const { ana, control, record } = await roomAt5()
    const putBackNow = await copied()
    const grant = await taken(ana, put(grantOf(cai.key, 'edit', 2)))
    await putBackNow()
    for (const follow of [followOf(3, 5, room, { control: grant.mark, record }), followOf(2, 6, room, { control, record: 'a7'.repeat(16) }), followOf(2, 6)]) {
      const again = await device(anaDesktop)
      again.send(follow)
      expect(typesOf(await again.drain())[0]).toBe('went-back')
    }
  })

  it('goes on as ever where the marks are the relay’s own, where it holds none yet, and at the last record a checkpoint covers', async () => {
    const { ana, control, record } = await roomAt5()
    for (const follow of [followOf(2, 5, room, { control, record }), followOf(2, 5), followOf(2, 3)]) {
      const again = await device(anaLaptop)
      again.send(follow)
      const heard = typesOf(await again.drain())
      expect(heard[0]).toBe('caught-up')
      expect(heard).not.toContain('went-back')
    }
    await taken(ana, recordOf(anaDesktop, bytes('the whole node'), 5))
    const at = await device(anaLaptop)
    at.send(followOf(2, 5, room, { control, record }))
    expect(typesOf(await at.drain())).toEqual(['caught-up', 'record'])
    const apart = await device(anaLaptop)
    apart.send(followOf(2, 5, room, { control, record: 'a7'.repeat(16) }))
    expect(typesOf(await apart.drain())[0]).toBe('went-back')
  })
})

describe('the control documents a relay lost', () => {
  it('come back from any member, in turn, and each follower hears them with the one who brought them', async () => {
    const { ana } = await roomAt5()
    await taken(ana, put(grantOf(dan.key, 'edit', 2)))
    const putBackNow = await copied()
    const [removal, epoch, grant] = [removalOf(dan.key, 3), epochOf(1, 4), grantOf(cai.key, 'view', 5)]
    await taken(ana, put(removal))
    await taken(ana, { type: 'put-control', id: nextId(), room, control: epoch, wraps: [epochWrap(1)] })
    await taken(ana, put(grant))
    await putBackNow()
    const [atDan, atBea] = [await device(danLaptop), await device(beaLaptop)]
    atDan.send(followOf(0, 0))
    atBea.send(followOf(0, 0))
    await Promise.all([atDan.drain(), atBea.drain()])
    // Bea's computer, with Ana's off, brings what Ana's key signed, with one the log holds already.
    expect(await taken(atBea, putBack(grantOf(bea.key, 'edit', 1), removal, epoch, grant))).toMatchObject({ n: 0, mark: null })
    expect(logged()).toEqual(['room-open 0', 'member-grant 1', 'member-grant 2', 'member-removal 3', 'epoch 4', 'member-grant 5'])
    expect((await atBea.drain()).flatMap((m) => (m.type === 'control' ? [m.n] : []))).toEqual([4, 5, 6])
    // Dan is out again: he hears the removal and follows no more.
    expect((await atDan.drain()).flatMap((m) => (m.type === 'control' ? [m.n] : []))).toContain(4)
    atDan.send(followOf(3, 0))
    expect(await atDan.next('error')).toMatchObject({ code: 'not-allowed' })
  })

  it('let in the member whose own grant was among them, and nobody the documents do not name', async () => {
    const { ana } = await roomAt5()
    const putBackNow = await copied()
    const grant = grantOf(cai.key, 'edit', 2)
    await taken(ana, put(grant))
    await putBackNow()
    const atDan = await device(danLaptop)
    expect(await atDan.ask(putBack(grant))).toMatchObject({ type: 'error', code: 'not-allowed' })
    expect(logged()).toHaveLength(2)
    const atCai = await device(caiLaptop)
    atCai.send(followOf(3, 0))
    expect(await atCai.next('error')).toMatchObject({ code: 'not-allowed' })
    await taken(atCai, putBack(grant))
    atCai.send(followOf(0, 0))
    expect(await atCai.next('caught-up')).toMatchObject({ control: { n: 3 } })
  })

  it('pass over what does not count: an epoch out of turn, a stranger’s accept, one whose signature fails and a second open', async () => {
    await roomAt5()
    const atBea = await device(beaLaptop)
    const forged = { ...grantOf(cai.key, 'edit', 2), subject: dan.key }
    const accept = makeMemberAccept({ room, grant: 2, at: AT }, caiLaptop.seed, caiLaptop.proof)
    await taken(atBea, putBack(openOf(), epochOf(2, 3), forged, accept, epochOf(1, 4), epochOf(1, 5, AT + 1000)))
    expect(logged()).toEqual(['room-open 0', 'member-grant 1', 'epoch 4'])
  })

  it('are all refused where the room has no place for them, and nothing of them stays', async () => {
    await roomAt5()
    const putBackNow = await copied()
    const held = relay.store.room(room)?.bytes ?? 0
    await putBackNow({ ALEPH_RELAY_MAX_ROOM_BYTES: String(held + 700) })
    const atBea = await device(beaLaptop)
    expect(await atBea.ask(putBack(grantOf(cai.key, 'edit', 2), grantOf(dan.key, 'edit', 3)))).toMatchObject({ type: 'error', code: 'room-full' })
    expect(logged()).toHaveLength(2)
    // The roster goes with them: Carol is no member yet.
    const atCai = await device(caiLaptop)
    atCai.send(followOf(0, 0))
    expect(await atCai.next('error')).toMatchObject({ code: 'not-allowed' })
  })

  it('end the wait of a request to join that the copy brought back, where its person is a member again', async () => {
    const { ana } = await roomAt5()
    const atCai = await device(caiLaptop)
    await taken(atCai, knockOf(caiLaptop, 'Cai Rocha'))
    const putBackNow = await copied()
    const grant = grantOf(cai.key, 'edit', 2)
    await taken(ana, put(grant))
    await putBackNow()
    expect(relay.store.knocks(room)).toHaveLength(1)
    await taken(await device(beaLaptop), putBack(grant))
    expect(relay.store.knocks(room)).toHaveLength(0)
  })
})

describe('a checkpoint', () => {
  it('is refused where the record it covers is another than the room’s of that number, and another’s rows stay', async () => {
    const { ana, record } = await roomAt5()
    const putBackNow = await copied()
    const { n, mark } = await taken(ana, recordOf(anaDesktop, bytes('six')))
    await putBackNow()
    const atBea = await device(beaLaptop)
    await taken(atBea, recordOf(beaLaptop, bytes('another six')))
    // The checkpoint Ana's device cut before the copy went back waited through it, and is sent again on the new line.
    const again = await device(anaDesktop)
    expect(await again.ask(recordOf(anaDesktop, bytes('the whole node'), n, room, mark))).toMatchObject({ type: 'error', code: 'bad-covers' })
    expect(relay.store.records(room, 5)).toHaveLength(1)
    await taken(again, recordOf(anaDesktop, bytes('the whole node'), 5, room, record))
  })

  it('is refused where it does not cover the one before it, whose rows it may lack', async () => {
    const { ana } = await roomAt5()
    await taken(ana, recordOf(anaDesktop, bytes('the whole node'), 5))
    const atBea = await device(beaLaptop)
    expect(await atBea.ask(recordOf(beaLaptop, bytes('the whole node, by Bea'), 5))).toMatchObject({ type: 'error', code: 'bad-covers' })
    expect(await taken(atBea, recordOf(beaLaptop, bytes('the whole node, by Bea'), 6))).toMatchObject({ n: 7 })
  })

  it('goes to a device that heard all it covers, since it may hold what no record does', async () => {
    const { ana, control, record } = await roomAt5()
    await taken(ana, recordOf(anaDesktop, bytes('the whole node'), 5))
    const atBea = await device(beaLaptop)
    atBea.send(followOf(2, 5, room, { control, record }))
    expect(typesOf(await atBea.drain())).toEqual(['caught-up', 'record'])
  })
})

describe('a welcome', () => {
  it('names an owner’s rooms that have someone else in them, so one they stopped sharing is ended again', async () => {
    const { ana } = await roomAt5()
    const putBackNow = await copied()
    await taken(ana, put(removalOf(bea.key, 2)))
    const after = await device(anaLaptop)
    expect(await after.drain()).toEqual([])
    await putBackNow()
    const again = await device(anaLaptop)
    expect(await again.drain()).toMatchObject([{ type: 'granted', room, owner: anaPerson.key }])
  })
})

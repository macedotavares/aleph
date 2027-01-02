// The copy a page reads through a link that lets people edit, over real sockets and plain requests (docs/plans/
// network-2-links.md, R9). Ana owns the node, Bea is named to view or edit, and Cai comes by the link. Every value is invented.

import {
  linkKeysOf,
  linkSecretOf,
  makeEpoch,
  makeLinkJoin,
  makeMemberRemoval,
  makeNodeAudience,
  makeRemoval,
  nodeLinkOf,
  sealReading,
  signLinkRead,
  type AudienceInput,
} from '@aleph/identity'
import type { LinkReadAnswer, RelayClientMessage, RelayServerMessage, RoomControl } from '@aleph/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop, caiLaptop, danLaptop, tripPlan, type Device } from './test-support/parties.js'
import { AT, connect, epochWrap, grantOf, nextId, openOf, startTestRelay, type Client, type TestRelay } from './test-support/relay.js'

const room = tripPlan.key
const node = tripPlan.seed
let relay: TestRelay
const clients: Client[] = []

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  await relay.close()
})

async function device(as: Device): Promise<Client> {
  const client = await connect(relay, as)
  clients.push(client)
  return client
}
const TAKEN = { type: 'ack' }
const refused = (code: string) => ({ type: 'error', code })
const put = (client: Client, control: RoomControl): Promise<RelayServerMessage> => client.ask({ type: 'put-control', id: nextId(), room, control })
const edits = (number = 1): AudienceInput => ({ audience: 'link-edit', link: nodeLinkOf(node, number) })
const views: AudienceInput = { audience: 'link-view', link: nodeLinkOf(node, 1) }
const audience = (turn: number, seq: number, opens: AudienceInput) =>
  makeNodeAudience(node, { opens, turn, after: turn - 1, keeps: [], seq, at: AT + seq * 60_000 })
const epoch1 = (seq: number): RelayClientMessage => ({
  type: 'put-control',
  id: nextId(),
  room,
  control: makeEpoch(node, { epoch: 1, seq, at: AT }),
  wraps: [epochWrap(1)],
})
const seedOf = (number: number): Uint8Array => linkKeysOf(linkSecretOf(node, number), room).seed

/** A copy of `text` by `by`'s Aleph, as a message. */
function copyOf(by: Device, text: string, epoch = 0): Extract<RelayClientMessage, { type: 'put-reading' }> {
  const input = { room, author: by.person, epoch, bytes: new TextEncoder().encode(text) }
  const { signed, sealed } = sealReading(input, new Uint8Array(32).fill(7 + epoch), by.seed, by.proof)
  return { type: 'put-reading', id: nextId(), room, envelope: signed, bytes: Buffer.from(sealed).toString('base64') }
}

const at = (): string => `http://localhost:${relay.port}/v1/relay/reading`
const post = (body: string): Promise<Response> => fetch(at(), { method: 'POST', body })
/** What the relay answers whoever has link `number`, at `time`: its answer, or the status of its refusal. */
async function read(number = 1, { time = AT, address = relay.address } = {}): Promise<LinkReadAnswer | number> {
  const response = await post(JSON.stringify(signLinkRead({ room, relay: address, at: time }, seedOf(number))))
  return response.ok ? ((await response.json()) as LinkReadAnswer) : response.status
}
const bytesHeld = async (): Promise<string | null> => {
  const answer = await read()
  return typeof answer === 'number' ? `refused ${answer}` : (answer.reading?.bytes ?? null)
}

/** Ana's room, where Bea is named to edit and whoever has link 1 may too. */
async function opened(options: Parameters<typeof startTestRelay>[0] = {}): Promise<Client> {
  relay = await startTestRelay(options)
  const atAna = await device(anaDesktop)
  expect(await atAna.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject(TAKEN)
  expect(await put(atAna, grantOf(bea.key, 'edit', 1))).toMatchObject(TAKEN)
  expect(await put(atAna, audience(1, 2, edits()))).toMatchObject(TAKEN)
  return atAna
}

describe('the copy a page reads', () => {
  it('is handed to whoever has the link, the last one left, with the log and without its wraps', async () => {
    const atAna = await opened()
    expect(await put(atAna, epochWrap(0, bea.key))).toMatchObject(TAKEN)
    expect(await bytesHeld()).toBeNull()
    expect(await atAna.ask(copyOf(anaDesktop, 'The first'))).toMatchObject(TAKEN)
    const atBea = await device(beaLaptop)
    const last = copyOf(beaLaptop, 'The second')
    expect(await atBea.ask(last)).toMatchObject(TAKEN)
    const answer = await read()
    if (typeof answer === 'number') throw new Error(`refused ${answer}`)
    expect(answer.reading).toEqual({ envelope: last.envelope, bytes: last.bytes })
    expect(answer.controls.map((control) => ('purpose' in control ? control.purpose : 'device'))).toEqual(['room-open', 'member-grant', 'node-audience'])
    // The people in the room hold the node itself, and hear of no copy.
    expect((await atAna.drain()).map(({ type }) => type)).toEqual([])
  })

  it('is one for a room, counted in its bytes, and goes with an audience and with an epoch', async () => {
    const atAna = await opened()
    const before = relay.store.room(room)?.bytes ?? 0
    for (const text of ['A long first copy of the node', 'A short one']) expect(await atAna.ask(copyOf(anaDesktop, text))).toMatchObject(TAKEN)
    const held = relay.store.readingBytes(room)
    expect(held).toBeGreaterThan(0)
    expect(relay.store.room(room)?.bytes).toBe(before + held)
    expect(await atAna.ask(epoch1(3))).toMatchObject(TAKEN)
    expect(await bytesHeld()).toBeNull()
    expect(await atAna.ask(copyOf(anaDesktop, 'Under the old key'))).toMatchObject(refused('stale-epoch'))
    expect(await atAna.ask(copyOf(anaDesktop, 'Under the new one', 1))).toMatchObject(TAKEN)
    expect(await put(atAna, audience(2, 4, edits(2)))).toMatchObject(TAKEN)
    expect(relay.store.readingBytes(room)).toBe(0)
    expect(await read(1)).toBe(404)
    expect(await read(2)).toMatchObject({ reading: null })
  })

  it('is taken from someone who may edit alone, by the computer that signed it', async () => {
    const atAna = await opened()
    const atCai = await device(caiLaptop)
    expect(await atCai.ask(copyOf(caiLaptop, 'Not in the room'))).toMatchObject(refused('not-allowed'))
    expect(await atCai.ask(copyOf(anaDesktop, 'Ana’s, brought by Cai'))).toMatchObject(refused('not-allowed'))
    expect(await put(atCai, makeLinkJoin({ room, turn: 1, at: AT }, seedOf(1), caiLaptop.seed, caiLaptop.proof))).toMatchObject(TAKEN)
    expect(await atCai.ask(copyOf(caiLaptop, 'Cai came by the link'))).toMatchObject(TAKEN)
    const atBea = await device(beaLaptop)
    expect(await put(atAna, makeMemberRemoval(node, { person: bea.key, seq: 3, at: AT }))).toMatchObject(TAKEN)
    expect(await atBea.ask(copyOf(beaLaptop, 'After the removal'))).toMatchObject(refused('not-allowed'))
    const record = { ...copyOf(anaDesktop, 'A copy as a record'), type: 'put-record' }
    atAna.send(record)
    expect(await atAna.next('error')).toMatchObject(refused('malformed'))
  })

  it('is taken only while whoever has the link may edit, which a viewer then may too', async () => {
    relay = await startTestRelay()
    const atAna = await device(anaDesktop)
    await atAna.ask({ type: 'open', id: nextId(), room, control: openOf() })
    await put(atAna, grantOf(bea.key, 'view', 1))
    const atBea = await device(beaLaptop)
    expect(await atAna.ask(copyOf(anaDesktop, 'For named people'))).toMatchObject(refused('not-allowed'))
    await put(atAna, audience(1, 2, views))
    expect(await atAna.ask(copyOf(anaDesktop, 'For a link that views'))).toMatchObject(refused('not-allowed'))
    expect(await atBea.ask(copyOf(beaLaptop, 'By someone who can only view'))).toMatchObject(refused('not-allowed'))
    await put(atAna, audience(2, 3, edits()))
    expect(await atBea.ask(copyOf(beaLaptop, 'Raised by the link'))).toMatchObject(TAKEN)
  })

  it('fits a checkpoint’s limit and the room’s', async () => {
    const atAna = await opened({ env: { ALEPH_RELAY_MAX_CHECKPOINT_BYTES: '2000', ALEPH_RELAY_MAX_ROOM_BYTES: '5000' } })
    expect(await atAna.ask(copyOf(anaDesktop, 'a'.repeat(2000)))).toMatchObject(refused('record-too-large'))
    const atDan = await device(danLaptop)
    expect(await put(atDan, makeLinkJoin({ room, turn: 1, at: AT }, seedOf(1), danLaptop.seed, danLaptop.proof))).toMatchObject(TAKEN)
    // What is left past the part kept for the owner is too little for Dan's, and enough for Ana's, twice over since one takes the other's place.
    expect(await atDan.ask(copyOf(danLaptop, 'b'.repeat(300)))).toMatchObject(refused('room-full'))
    for (const text of ['c'.repeat(300), 'd'.repeat(300)]) expect(await atAna.ask(copyOf(anaDesktop, text))).toMatchObject(TAKEN)
  })
})

describe('a request to read', () => {
  it('without the link, with a link that only views and with one from before a reset is refused alike', async () => {
    const atAna = await opened()
    expect(await read(2)).toBe(404)
    expect(typeof (await read(1))).toBe('object')
    await put(atAna, audience(2, 3, views))
    expect(await read(1)).toBe(404)
    await put(atAna, audience(3, 4, { audience: 'people' }))
    expect(await read(1)).toBe(404)
    const another = signLinkRead({ room: ana.key, relay: relay.address, at: AT }, seedOf(1))
    expect((await post(JSON.stringify(another))).status).toBe(404)
  })

  it('is for this relay, within five minutes, and a POST of a request’s shape', async () => {
    await opened()
    expect(await read(1, { address: 'wss://another.example/v1/relay' })).toBe(403)
    expect(await read(1, { time: AT + 5 * 60_000 })).toMatchObject({ reading: null })
    expect(await read(1, { time: AT + 6 * 60_000 })).toBe(403)
    expect(await read(1, { time: AT - 6 * 60_000 })).toBe(403)
    for (const body of ['', 'not JSON', '{}', `"${'a'.repeat(10_000)}"`]) expect((await post(body)).status).toBe(400)
    const got = await fetch(at())
    expect(got.status).toBe(405)
    expect(got.headers.get('access-control-allow-origin')).toBeNull()
    expect((await fetch(`http://localhost:${relay.port}/v1/relay/other`, { method: 'POST' })).status).toBe(404)
  })

  it('hears of the computers that people in the room removed, those who signed nothing in its log among them', async () => {
    const gone = makeRemoval(bea.seed, beaLaptop.key, AT)
    await opened({ instance: { holdsName: () => true, removalsOf: (person) => (person === bea.key ? [gone] : []) } })
    expect(await read()).toMatchObject({ removals: [gone] })
  })
})

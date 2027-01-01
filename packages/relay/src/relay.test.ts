// The relay over real sockets (docs/plans/shared-node.md, SN1 step 4): who may open a room,
// follow it and put to it, the order records come back in, a checkpoint, presence, knocks
// and the hello. Each test starts a relay on port 0 and talks to it with Node's own
// WebSocket. Every value is invented.

import {
  linkKeysOf,
  linkSecretOf,
  makeLinkAnswer,
  makeLinkJoin,
  makeMemberAccept,
  makeMemberRemoval,
  makeNodeAudience,
  makeRelayHello,
  makeRoomOpen,
  makeWrap,
  nodeLinkOf,
  openOwnerWrap,
  roleOf,
  rosterOf,
  signBytes,
  signingBytes,
} from '@aleph/identity'
import { RELAY_PROTOCOLS, type PublicKeyHex, type RelayServerMessage } from '@aleph/shared'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ana as anaPerson,
  anaDesktop,
  anaLaptop,
  bea as beaPerson,
  beaLaptop,
  cai as caiPerson,
  caiLaptop,
  danLaptop,
  tripPlan,
} from './test-support/parties.js'
import {
  AT,
  connect,
  EPOCH_KEY,
  followOf,
  grantOf,
  knockOf,
  nextId,
  NODE,
  openOf,
  ownerWrapOf,
  recordOf,
  startTestRelay,
  turnAwayOf,
  type Client,
  type TestRelay,
} from './test-support/relay.js'

const room = tripPlan.key
let relay: TestRelay
const clients: Client[] = []

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  await relay.close()
})

/** A relay and a device of Ana's that has said hello to it. */
async function start(env: Record<string, string> = {}): Promise<Client> {
  relay = await startTestRelay({ env })
  return device()
}
async function device(as = anaDesktop, hello = true): Promise<Client> {
  const client = await connect(relay, as, hello)
  clients.push(client)
  return client
}
/** Ana's room, opened, with a grant of `role` to Bea when one is given. */
async function openRoom(ana: Client, beaRole?: 'edit' | 'view'): Promise<void> {
  expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'ack', n: 1 })
  if (beaRole !== undefined)
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaPerson.key, beaRole) })).toMatchObject({ type: 'ack', n: 2 })
}
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const numbers = (messages: RelayServerMessage[]) => messages.flatMap((m) => (m.type === 'record' ? [m.n] : []))

describe('the hello', () => {
  it('opens with a challenge, refuses a hello signed for another challenge and ends the connection', async () => {
    const ana = await start()
    const own = await device(anaLaptop, false)
    own.send({
      type: 'hello',
      protocol: RELAY_PROTOCOLS.newest,
      hello: makeRelayHello({ challenge: 'a'.repeat(64), relay: relay.address }, anaLaptop.seed, anaLaptop.proof),
    })
    expect(await own.next('error')).toMatchObject({ code: 'bad-hello' })
    expect(await own.closed).toBe(1008)
    expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'ack' })
  })

  it('refuses a hello signed for another relay, and every message before a hello', async () => {
    relay = await startTestRelay()
    const early = await device(anaDesktop, false)
    expect(await early.ask({ type: 'open', id: 7, room, control: openOf() })).toMatchObject({ type: 'error', code: 'no-hello', id: 7 })
    const other = await device(anaLaptop, false)
    const challenge = 'b'.repeat(64)
    other.send({
      type: 'hello',
      protocol: RELAY_PROTOCOLS.newest,
      hello: makeRelayHello({ challenge, relay: 'wss://elsewhere.example/v1/relay' }, anaLaptop.seed, anaLaptop.proof),
    })
    expect(await other.next('error')).toMatchObject({ code: 'bad-hello' })
  })

  it('refuses a hello in a version it doesn’t speak, and ends the connection', async () => {
    relay = await startTestRelay()
    const newer = await device(anaLaptop, false)
    const hello = makeRelayHello({ challenge: 'c'.repeat(64), relay: relay.address }, anaLaptop.seed, anaLaptop.proof)
    newer.send({ type: 'hello', protocol: RELAY_PROTOCOLS.newest + 1, hello })
    expect(await newer.next('error')).toMatchObject({ code: 'bad-protocol' })
    expect(await newer.closed).toBe(1008)
  })

  it('refuses a message that is no message, with the sentence that says why', async () => {
    const ana = await start()
    ana.send(followOf(0, 0, 'not a key'))
    expect(await ana.next('error')).toMatchObject({ code: 'malformed', message: expect.stringContaining('room') as string })
  })
})

describe('a node opened by a link', () => {
  it('has no document of it taken yet, from the owner or from someone who has the link', async () => {
    const ana = await start()
    await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })
    const link = nodeLinkOf(tripPlan.seed, 1)
    const edits = makeNodeAudience(tripPlan.seed, { opens: { audience: 'link-edit', link }, turn: 1, after: 0, keeps: [], seq: 1, at: AT })
    const answer = makeLinkAnswer(tripPlan.seed, { to: { turn: 1, digest: 'd'.repeat(64) }, opens: { opens: 'nothing' }, seq: 2, at: AT })
    const { seed } = linkKeysOf(linkSecretOf(tripPlan.seed, 1), room)
    const join = makeLinkJoin({ room, turn: 1, at: AT }, seed, caiLaptop.seed, caiLaptop.proof)
    const refused = { type: 'error', code: 'bad-document' }
    for (const control of [edits, answer]) expect(await ana.ask({ type: 'put-control', id: nextId(), room, control })).toMatchObject(refused)
    const atCai = await device(caiLaptop)
    expect(await atCai.ask({ type: 'put-control', id: nextId(), room, control: join })).toMatchObject(refused)
    // An audience with no link is the owner's to put, as before.
    const people = makeNodeAudience(tripPlan.seed, { opens: { audience: 'people' }, turn: 1, after: 0, keeps: [], seq: 1, at: AT })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: people })).toMatchObject({ type: 'ack', n: 2 })
  })
})

describe('opening a room', () => {
  it('takes only a document signed by the key the room is named for', async () => {
    const ana = await start()
    const forged = { ...openOf(), node: '019b5a00-7c00-7000-8000-00000000000f' }
    expect(await ana.ask({ type: 'open', id: nextId(), room, control: forged })).toMatchObject({ type: 'error', code: 'bad-document' })
    const anothersKey = makeRoomOpen(caiPerson.seed, { owner: anaPerson.key, node: NODE, at: AT })
    expect(await ana.ask({ type: 'open', id: nextId(), room, control: anothersKey })).toMatchObject({ type: 'error', code: 'malformed' })
    expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'ack', room, n: 1 })
    expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'error', code: 'room-exists' })
  })

  it('is for a device of the owner the document names, whom the operator lets open rooms', async () => {
    const ana = await start({ ALEPH_RELAY_OPEN: 'listed', ALEPH_RELAY_KEYS: caiPerson.key })
    expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'error', code: 'not-allowed' })
    await relay.close()
    const listed = await start({ ALEPH_RELAY_OPEN: 'listed', ALEPH_RELAY_KEYS: anaPerson.key })
    const bea = await device(beaLaptop)
    expect(await bea.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'error', code: 'not-allowed' })
    expect(await listed.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'ack', n: 1 })
  })

  // An instance isn't open to strangers (Miguel, 2026-12-30): a handle there lets a person share, and they alone let anyone else in.
  it('is, on an instance, for someone with a handle there, and whoever they let in needs none', async () => {
    let handles: PublicKeyHex[] = [beaPerson.key]
    relay = await startTestRelay({ env: { ALEPH_RELAY_OPEN: '' }, instance: { holdsName: (person) => handles.includes(person), removalsOf: () => [] } })
    const ana = await device()
    expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject({ type: 'error', code: 'not-allowed' })
    handles = [anaPerson.key]
    await openRoom(ana, 'edit')
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    expect(await bea.ask(recordOf(beaLaptop, bytes('Book the ferry')))).toMatchObject({ type: 'ack' })
  })
})

describe('who follows and who puts', () => {
  it('keeps a stranger from following, putting a record and putting a document', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const cai = await device(caiLaptop)
    cai.send(followOf(0, 0))
    expect(await cai.next('error')).toMatchObject({ code: 'not-allowed', room })
    expect(await cai.ask(recordOf(caiLaptop, bytes('Book the ferry')))).toMatchObject({ type: 'error', code: 'not-allowed' })
    expect(await cai.ask({ type: 'put-control', id: nextId(), room, control: grantOf(caiLaptop.person, 'edit') })).toMatchObject({
      type: 'error',
      code: 'not-allowed',
    })
    expect(await cai.drain()).toEqual([])
  })

  it('lets a viewer follow and read, and refuses the viewer’s records', async () => {
    const ana = await start()
    await openRoom(ana, 'view')
    expect(await ana.ask(recordOf(anaDesktop, bytes('Call the harbour office')))).toMatchObject({ type: 'ack', n: 1 })
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    expect(await bea.next('control')).toMatchObject({ n: 1, records: 0 })
    expect(await bea.next('control')).toMatchObject({ n: 2, control: { purpose: 'member-grant', role: 'view' } })
    expect(await bea.next('record')).toMatchObject({ n: 1 })
    expect(await bea.ask(recordOf(beaLaptop, bytes('Pack the maps')))).toMatchObject({ type: 'error', code: 'not-editor' })
  })

  it('refuses a record its device did not sign, and a record from an epoch no document started', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    expect(await ana.ask(recordOf(beaLaptop, bytes('Book the ferry')))).toMatchObject({ type: 'error', code: 'not-allowed' })
    const { sealChange } = await import('@aleph/identity')
    const { signed, sealed } = sealChange(
      { room, author: anaPerson.key, epoch: 3, kind: 'update', peer: '42', bytes: bytes('x') },
      EPOCH_KEY,
      anaDesktop.seed,
      anaDesktop.proof,
    )
    const later = { type: 'put-record' as const, id: nextId(), room, envelope: signed, bytes: Buffer.from(sealed).toString('base64') }
    expect(await ana.ask(later)).toMatchObject({ type: 'error', code: 'unknown-epoch' })
  })

  it('stores no statement of the node’s key that has no number, and takes a number twice: the roster’s rule settles it', async () => {
    const ana = await start()
    await openRoom(ana)
    const body = { v: 1, purpose: 'member-grant', issuer: room, subject: beaPerson.key, role: 'edit', issued_at: '2026-12-26T10:05:00Z' }
    const unnumbered = { ...body, sig: signBytes(tripPlan.seed, signingBytes('member-grant', body)) }
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: unnumbered as never })).toMatchObject({
      type: 'error',
      code: 'malformed',
      message: expect.stringContaining('seq') as string,
    })
    // Two of Ana's computers each sign number 1 before hearing the other: the relay keeps both, and view holds over edit.
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaPerson.key, 'edit', 1) })).toMatchObject({ type: 'ack', n: 2 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaPerson.key, 'view', 1) })).toMatchObject({ type: 'ack', n: 3 })
    const bea = await device(beaLaptop)
    expect(await bea.ask(recordOf(beaLaptop, bytes('Pack the maps')))).toMatchObject({ type: 'error', code: 'not-editor' })
  })

  it('stops a removed member’s following, and keeps the documents of the owner’s key to the owner', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const bea = await device(beaLaptop)
    bea.send(followOf(2, 0))
    expect((await bea.drain()).map((m) => m.type)).toEqual(['caught-up', 'needs-wrap'])
    expect(await bea.ask({ type: 'put-control', id: nextId(), room, control: grantOf(caiPerson.key, 'edit', 6) })).toMatchObject({
      type: 'error',
      code: 'not-allowed',
    })
    const removal = makeMemberRemoval(tripPlan.seed, { person: beaPerson.key, seq: 9, at: AT + 10 * 60_000 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removal })).toMatchObject({ type: 'ack', n: 3 })
    expect(await bea.next('control')).toMatchObject({ n: 3, control: { purpose: 'member-removal' } })
    expect(await ana.ask(recordOf(anaDesktop, bytes('After Bea left')))).toMatchObject({ type: 'ack' })
    expect(await bea.drain()).toEqual([])
  })
})

describe('caught-up (docs/formats/shared-node.md, The line to a relay)', () => {
  const typesOf = (messages: RelayServerMessage[]): string[] => messages.map((m) => m.type)

  it('follows the last control document a follow replays, and comes before the first record', async () => {
    const ana = await start()
    await openRoom(ana, 'view')
    expect(await ana.ask(recordOf(anaDesktop, bytes('Book the ferry')))).toMatchObject({ type: 'ack', n: 1 })
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    const heard = await bea.drain()
    expect(typesOf(heard)).toEqual(['control', 'control', 'caught-up', 'record', 'needs-wrap'])
    expect(heard[2]).toMatchObject({ type: 'caught-up', room, control: { n: 2 }, record: { n: 1 } })
  })

  it('is said alone to a device that held every control document already, and once for each follow', async () => {
    const ana = await start()
    await openRoom(ana, 'view')
    const bea = await device(beaLaptop)
    bea.send(followOf(2, 0))
    expect(typesOf(await bea.drain())).toEqual(['caught-up', 'needs-wrap'])
    // A room with its open alone, followed by its owner's other computer from the start and again from where it stands.
    const laptop = await device(anaLaptop)
    await laptop.next('granted')
    laptop.send(followOf(0, 0))
    expect(typesOf(await laptop.drain()).filter((type) => type !== 'needs-wrap')).toEqual(['control', 'control', 'caught-up'])
    laptop.send(followOf(2, 0))
    expect(typesOf(await laptop.drain()).filter((type) => type !== 'needs-wrap')).toEqual(['caught-up'])
  })

  it('is not said again for a document stored after it: that one arrives alone', async () => {
    const ana = await start()
    await openRoom(ana)
    const laptop = await device(anaLaptop)
    laptop.send(followOf(0, 0))
    expect(typesOf(await laptop.drain())).toEqual(['control', 'caught-up', 'needs-wrap'])
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaPerson.key, 'edit') })).toMatchObject({ type: 'ack', n: 2 })
    // Bea's devices hold no wrap yet, which the relay says after the grant: no second `caught-up` comes with it.
    expect(typesOf(await laptop.drain())).toEqual(['control', 'needs-wrap'])
  })

  it('tells someone removed and named again that the log is whole only after the grant that names them again', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const removal = makeMemberRemoval(tripPlan.seed, { person: beaPerson.key, seq: 2, at: AT + 2 * 60_000 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removal })).toMatchObject({ type: 'ack', n: 3 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaPerson.key, 'view', 3) })).toMatchObject({ type: 'ack', n: 4 })
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    const heard = await bea.drain()
    expect(typesOf(heard)).toEqual(['control', 'control', 'control', 'control', 'caught-up', 'needs-wrap'])
    const documents = heard.flatMap((m) => (m.type === 'control' ? [m.control] : []))
    const beaIn = (count: number): string | null => {
      const roster = rosterOf(room, documents.slice(0, count), { removals: [] })
      return roster === null ? null : roleOf(roster, beaPerson.key)
    }
    // Read a document at a time, the log says she can edit, then that she was removed, and only whole that she can view.
    expect([beaIn(2), beaIn(3), beaIn(4)]).toEqual(['edit', null, 'view'])
    expect(heard.findIndex((m) => m.type === 'caught-up')).toBe(4)
  })
})

describe('an accept (docs/formats/shared-node.md, Accepting)', () => {
  const acceptBy = (device: typeof beaLaptop, grant = 1) => makeMemberAccept({ room, grant, at: AT + 6 * 60_000 }, device.seed, device.proof)

  it('is kept in the room’s log from a member’s own device, heard by the owner at once and by a computer that follows later', async () => {
    const ana = await start()
    await openRoom(ana, 'view')
    ana.send(followOf(2, 0))
    await ana.drain()
    const bea = await device(beaLaptop)
    expect(await bea.ask({ type: 'put-control', id: nextId(), room, control: acceptBy(beaLaptop) })).toMatchObject({ type: 'ack', n: 3 })
    expect(await ana.next('control')).toMatchObject({ n: 3, control: { accept: { person: beaPerson.key, grant: 1 } } })
    // Ana's laptop wasn't running: it reads the same word from the log.
    const laptop = await device(anaLaptop)
    laptop.send(followOf(0, 0))
    const documents = (await laptop.drain()).flatMap((m) => (m.type === 'control' ? [m.control] : []))
    expect(rosterOf(room, documents, { removals: [] })?.members.map((member) => [member.person, member.accepted])).toEqual([
      [anaPerson.key, true],
      [beaPerson.key, true],
    ])
  })

  // A device whose line dropped before the answer sends the same document again (macedotavares/aleph-backlog#2411).
  it('put again is answered with the number it has, stored once, and told to no one twice', async () => {
    const ana = await start()
    await openRoom(ana, 'view')
    ana.send(followOf(2, 0))
    await ana.drain()
    const control = acceptBy(beaLaptop)
    const bea = await device(beaLaptop)
    expect(await bea.ask({ type: 'put-control', id: nextId(), room, control })).toMatchObject({ type: 'ack', n: 3 })
    const again = await device(beaLaptop)
    expect(await again.ask({ type: 'put-control', id: nextId(), room, control })).toMatchObject({ type: 'ack', n: 3 })
    expect(relay.store.controls(room, 2)).toHaveLength(1)
    expect((await ana.drain()).filter((m) => m.type === 'control')).toHaveLength(1)
  })

  it('is taken from no one but a member’s own device', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    // Ana's desktop puts the accept Bea's laptop signed, and Cai, whom nobody named, puts one of their own.
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: acceptBy(beaLaptop) })).toMatchObject({ type: 'error', code: 'not-allowed' })
    const cai = await device(caiLaptop)
    expect(await cai.ask({ type: 'put-control', id: nextId(), room, control: acceptBy(caiLaptop) })).toMatchObject({ type: 'error', code: 'not-allowed' })
    const bea = await device(beaLaptop)
    const changed = { ...acceptBy(beaLaptop), accept: { ...acceptBy(beaLaptop).accept, grant: 2 } }
    expect(await bea.ask({ type: 'put-control', id: nextId(), room, control: changed })).toMatchObject({ type: 'error', code: 'bad-document' })
  })
})

describe('records', () => {
  it('come back in order from a given number, and reach the room’s other followers as they are stored', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const bea = await device(beaLaptop)
    bea.send(followOf(2, 0))
    const texts = ['Book the ferry', 'Pack the maps', 'Call the harbour office']
    for (const [i, text] of texts.entries()) expect(await ana.ask(recordOf(anaDesktop, bytes(text)))).toMatchObject({ type: 'ack', room, n: i + 1 })
    expect(numbers(await bea.drain())).toEqual([1, 2, 3])
    const laptop = await device(anaLaptop)
    await laptop.next('granted')
    laptop.send(followOf(2, 1))
    const caughtUp = await laptop.drain()
    expect(numbers(caughtUp)).toEqual([2, 3])
    const sent = recordOf(anaDesktop, bytes('Pack the maps'))
    expect(caughtUp.map((m) => m.type)).toEqual(['caught-up', 'record', 'record', 'needs-wrap'])
    expect(caughtUp[1]).toMatchObject({ type: 'record', room, n: 2, envelope: { change: { author: anaPerson.key, kind: 'update', epoch: 0 } } })
    expect(sent.type).toBe('put-record')
  })

  it('a checkpoint drops what it covers, and a later follow gets the checkpoint and the tail', async () => {
    const ana = await start()
    await openRoom(ana)
    for (const text of ['one', 'two', 'three']) await ana.ask(recordOf(anaDesktop, bytes(text)))
    expect(await ana.ask(recordOf(anaDesktop, bytes('the whole node'), 9))).toMatchObject({ type: 'error', code: 'bad-covers' })
    expect(await ana.ask(recordOf(anaDesktop, bytes('the whole node'), 2))).toMatchObject({ type: 'ack', n: 4 })
    expect(relay.store.records(room, 0).map((record) => record.n)).toEqual([3])
    expect(await ana.ask(recordOf(anaDesktop, bytes('five')))).toMatchObject({ type: 'ack', n: 5 })
    const laptop = await device(anaLaptop)
    laptop.send(followOf(1, 0))
    const fresh = await laptop.drain()
    expect(numbers(fresh)).toEqual([3, 4, 5])
    expect(fresh.find((m) => m.type === 'record' && m.n === 4)).toMatchObject({ covers: 2, envelope: { change: { kind: 'checkpoint' } } })
    const behind = await device(anaDesktop)
    behind.send(followOf(1, 3))
    // The checkpoint goes to everyone who hasn't heard it, with what it covers heard already too.
    expect(numbers(await behind.drain())).toEqual([4, 5])
    expect(await ana.ask(recordOf(anaDesktop, bytes('older'), 1))).toMatchObject({ type: 'error', code: 'bad-covers' })
  })

  it('a record the relay fails on is answered with its request’s number, and the connection goes on', async () => {
    const ana = await start()
    await openRoom(ana)
    const put = relay.store.putRecord.bind(relay.store)
    relay.store.putRecord = () => {
      throw new Error('the disk is full')
    }
    const failed = recordOf(anaDesktop, bytes('Book the ferry'))
    expect(await ana.ask(failed)).toMatchObject({ type: 'error', code: 'internal', id: (failed as { id: number }).id })
    relay.store.putRecord = put
    expect(await ana.ask(recordOf(anaDesktop, bytes('Book the ferry')))).toMatchObject({ type: 'ack', room, n: 1 })
  })
})

describe('presence, knocks and wraps', () => {
  it('passes presence to the room’s other connection, named by its device', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const bea = await device(beaLaptop)
    ana.send(followOf(2, 0))
    bea.send(followOf(2, 0))
    await ana.drain()
    await bea.drain()
    ana.send({ type: 'presence', room, epoch: 0, bytes: 'cHJlc2VuY2U=' })
    expect(await bea.next('presence')).toEqual({ type: 'presence', room, device: anaDesktop.key, epoch: 0, bytes: 'cHJlc2VuY2U=' })
    expect(await ana.drain()).toEqual([])
    const cai = await device(caiLaptop)
    cai.send({ type: 'presence', room, epoch: 0, bytes: 'cHJlc2VuY2U=' })
    expect(await cai.next('error')).toMatchObject({ code: 'not-allowed' })
  })

  it('keeps a stranger’s knock for the owner’s devices until a grant answers it', async () => {
    const ana = await start()
    await openRoom(ana)
    ana.send(followOf(1, 0))
    const bea = await device(beaLaptop)
    const sent = knockOf(beaLaptop, 'Bea Sousa')
    expect(await bea.ask(sent)).toMatchObject({ type: 'ack', n: 1 })
    expect(await ana.next('knock')).toMatchObject({ room, n: 1, request: { request: { person: beaPerson.key } } })
    const laptop = await device(anaLaptop)
    laptop.send(followOf(1, 0))
    expect(await laptop.next('knock')).toMatchObject({ n: 1 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaPerson.key, 'edit') })).toMatchObject({ type: 'ack' })
    expect(relay.store.knocks(room)).toEqual([])
  })

  it('replaces a person’s waiting knock with their newest, so a fresh invitation works at once', async () => {
    const ana = await start({ ALEPH_RELAY_MAX_KNOCKS: '2' })
    await openRoom(ana)
    const bea = await device(beaLaptop)
    expect(await bea.ask(knockOf(beaLaptop, 'Bea Sousa', room, '01'.repeat(16)))).toMatchObject({ type: 'ack', n: 1 })
    expect(await bea.ask(knockOf(beaLaptop, 'Bea Sousa', room, '02'.repeat(16)))).toMatchObject({ type: 'ack', n: 2 })
    const laptop = await device(anaLaptop)
    laptop.send(followOf(1, 0))
    expect(await laptop.next('knock')).toMatchObject({ n: 2, request: { request: { person: beaPerson.key, invite: '02'.repeat(16) } } })
    expect((await laptop.drain()).filter((m) => m.type === 'knock')).toEqual([])
    expect(relay.store.knocks(room).map((held) => held.n)).toEqual([2])
    const cai = await device(caiLaptop)
    for (const invite of ['03', '04', '05', '06'])
      expect(await cai.ask(knockOf(caiLaptop, 'Cai Rocha', room, invite.repeat(16)))).toMatchObject({ type: 'ack' })
    expect(relay.store.knocks(room).map((held) => held.person)).toEqual([beaPerson.key, caiLaptop.person])
    const dan = await device(danLaptop)
    expect(await dan.ask(knockOf(danLaptop, 'Dan Reis'))).toMatchObject({ type: 'error', code: 'too-many-knocks' })
  })

  it('refuses a knock its device did not sign, and lets a knock lapse after seven days', async () => {
    const ana = await start({ ALEPH_RELAY_MAX_KNOCKS: '1' })
    await openRoom(ana)
    const cai = await device(caiLaptop)
    expect(await cai.ask(knockOf(beaLaptop, 'Bea Sousa'))).toMatchObject({ type: 'error', code: 'not-allowed' })
    expect(await cai.ask(knockOf(caiLaptop, 'Cai Rocha'))).toMatchObject({ type: 'ack' })
    const bea = await device(beaLaptop)
    expect(await bea.ask(knockOf(beaLaptop, 'Bea Sousa'))).toMatchObject({ type: 'error', code: 'too-many-knocks' })
    relay.setClock(AT + 8 * 24 * 60 * 60_000)
    expect(await bea.ask(knockOf(beaLaptop, 'Bea Sousa'))).toMatchObject({ type: 'ack' })
  })

  it('passes the owner’s turn-away to the person who asked, now and whenever they follow or knock again', async () => {
    const ana = await start()
    await openRoom(ana)
    ana.send(followOf(1, 0))
    const cai = await device(caiLaptop)
    expect(await cai.ask(knockOf(caiLaptop, 'Cai Rocha'))).toMatchObject({ type: 'ack', n: 1 })
    await ana.next('knock')
    const turn = turnAwayOf(caiLaptop)
    expect(await ana.ask(turn)).toMatchObject({ type: 'ack', n: 1 })
    const answer = (turn as { answer: unknown }).answer
    expect(await cai.next('turned-away')).toEqual({ type: 'turned-away', room, answer })
    expect(relay.store.knocks(room)).toEqual([])
    // Cai's Aleph was away when Ana's answered: a follow is refused, and the answer comes with the refusal.
    const later = await device(caiLaptop)
    later.send(followOf(0, 0))
    expect(await later.next('error')).toMatchObject({ code: 'not-allowed' })
    expect(await later.next('turned-away')).toMatchObject({ answer })
    // The same request again is answered by the relay alone, with Ana's devices gone, and kept for nobody.
    ana.close()
    expect(await later.ask(knockOf(caiLaptop, 'Cai Rocha'))).toMatchObject({ type: 'ack', n: 0 })
    expect(await later.next('turned-away')).toMatchObject({ answer })
    expect(relay.store.knocks(room)).toEqual([])
    // A request with a fresh invitation drops the answer and waits for the owner.
    expect(await later.ask(knockOf(caiLaptop, 'Cai Rocha', room, 'ef'.repeat(16)))).toMatchObject({ type: 'ack', n: 2 })
    expect(relay.store.answerFor(room, caiLaptop.person)).toBeUndefined()
    expect((await later.drain()).filter((m) => m.type === 'turned-away')).toEqual([])
  })

  it('takes a turn-away only from the owner’s devices, signed by the room’s key, for a request that waits with its invitation', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const bea = await device(beaLaptop)
    const cai = await device(caiLaptop)
    expect(await ana.ask(turnAwayOf(caiLaptop))).toMatchObject({ type: 'error', code: 'no-knock' })
    expect(await cai.ask(knockOf(caiLaptop, 'Cai Rocha'))).toMatchObject({ type: 'ack' })
    expect(await bea.ask(turnAwayOf(caiLaptop))).toMatchObject({ type: 'error', code: 'not-allowed' })
    expect(await ana.ask(turnAwayOf(caiLaptop, 'ab'.repeat(16), caiPerson))).toMatchObject({ type: 'error', code: 'malformed' })
    const turn = turnAwayOf(caiLaptop) as { answer: Record<string, unknown> } & Parameters<Client['ask']>[0]
    expect(await ana.ask({ ...turn, answer: { ...turn.answer, answer: 'ended' } } as Parameters<Client['ask']>[0])).toMatchObject({
      type: 'error',
      code: 'bad-document',
    })
    expect(await ana.ask(turnAwayOf(caiLaptop, 'ef'.repeat(16)))).toMatchObject({ type: 'error', code: 'no-knock' })
    expect(relay.store.knocks(room)).toHaveLength(1)
    expect((await cai.drain()).filter((m) => m.type === 'turned-away')).toEqual([])
  })

  it('lets an answer lapse after seven days', async () => {
    const ana = await start()
    await openRoom(ana)
    const cai = await device(caiLaptop)
    expect(await cai.ask(knockOf(caiLaptop, 'Cai Rocha'))).toMatchObject({ type: 'ack' })
    expect(await ana.ask(turnAwayOf(caiLaptop))).toMatchObject({ type: 'ack' })
    await cai.next('turned-away')
    relay.setClock(AT + 8 * 24 * 60 * 60_000)
    cai.send(followOf(0, 0))
    expect(await cai.next('error')).toMatchObject({ code: 'not-allowed' })
    expect(await cai.ask(knockOf(caiLaptop, 'Cai Rocha'))).toMatchObject({ type: 'ack', n: 2 })
    expect((await cai.drain()).filter((m) => m.type === 'turned-away')).toEqual([])
  })

  it('tells the room which members’ devices lack a wrap of its key, until one is put', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    ana.send(followOf(2, 0))
    const bea = await device(beaLaptop)
    bea.send(followOf(2, 0))
    expect((await ana.next('needs-wrap')).devices.map((statement) => statement.subject)).toEqual([anaDesktop.key])
    const asked = await ana.next('needs-wrap')
    expect(asked.devices.map((statement) => statement.subject).sort()).toEqual([anaDesktop.key, beaLaptop.key].sort())
    expect(await bea.next('needs-wrap')).toEqual(asked)
    const wrap = makeWrap({ room, to: beaLaptop.key, kind: 'device', epoch: 0, epochKey: EPOCH_KEY }, anaDesktop.seed, anaDesktop.proof)
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: wrap })).toMatchObject({ type: 'ack', n: 3 })
    expect(await bea.next('control')).toMatchObject({ n: 3, control: { wrap: { to: beaLaptop.key } } })
    expect(relay.store.hasWrap(room, 0, beaLaptop.key)).toBe(true)
  })
})

describe('a person named in a room (docs/plans/network.md, rule 3)', () => {
  const wrapFor = (person: PublicKeyHex) => makeWrap({ room, to: person, kind: 'person', epoch: 0, epochKey: EPOCH_KEY }, anaDesktop.seed, anaDesktop.proof)
  const granted = (messages: RelayServerMessage[]) => messages.filter((m) => m.type === 'granted')
  /** Ana names Bea: the grant, then the content key wrapped for Bea's own key. */
  async function name(ana: Client): Promise<void> {
    await openRoom(ana, 'edit')
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: wrapFor(beaPerson.key) })).toMatchObject({ type: 'ack', n: 3 })
  }

  it('hears of it at once on a device that is connected, and after the welcome of one that comes later', async () => {
    const ana = await start()
    const bea = await device(beaLaptop)
    const cai = await device(caiLaptop)
    await name(ana)
    expect(await bea.next('granted')).toEqual({ type: 'granted', room, node: NODE, owner: anaPerson.key })
    const later = await device(beaLaptop)
    expect(await later.next('granted')).toEqual({ type: 'granted', room, node: NODE, owner: anaPerson.key })
    // Once for each, and nobody else hears it: not the owner, and not a stranger.
    expect(granted([...(await bea.drain()), ...(await later.drain()), ...(await ana.drain()), ...(await cai.drain())])).toEqual([])
  })

  it('isn’t told again on a device that follows the room', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    await bea.next('needs-wrap')
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: wrapFor(beaPerson.key) })).toMatchObject({ type: 'ack' })
    expect(granted(await bea.drain())).toEqual([])
  })

  it('hears nothing of a room its owner removed them from, nor of a wrap with no grant', async () => {
    const ana = await start()
    await name(ana)
    const removal = makeMemberRemoval(tripPlan.seed, { person: beaPerson.key, seq: 9, at: AT + 10 * 60_000 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removal })).toMatchObject({ type: 'ack' })
    const cai = await device(caiLaptop)
    await ana.ask({ type: 'put-control', id: nextId(), room, control: wrapFor(caiPerson.key) })
    const bea = await device(beaLaptop)
    expect(granted([...(await bea.drain()), ...(await cai.drain())])).toEqual([])
  })
})

describe('the node’s key for its owner (D23)', () => {
  const ownerWraps = (messages: RelayServerMessage[]) => messages.flatMap((m) => (m.type === 'owner-wrap' ? [m.wrap] : []))

  it('keeps an owner wrap for the owner’s devices: one that follows now hears it, and one that follows later is sent every one', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const laptop = await device(anaLaptop)
    laptop.send(followOf(2, 0))
    await laptop.next('needs-wrap')
    const forAna = ownerWrapOf(anaPerson.key, 'person')
    expect(await ana.ask(forAna)).toMatchObject({ type: 'ack', n: 0 })
    expect(await laptop.next('owner-wrap')).toEqual({ type: 'owner-wrap', room, wrap: forAna.wrap })
    const forLaptop = ownerWrapOf(anaLaptop.key, 'device')
    expect(await ana.ask(forLaptop)).toMatchObject({ type: 'ack', n: 0 })
    expect((await laptop.next('owner-wrap')).wrap).toEqual(forLaptop.wrap)
    // The device that put them hears only its acknowledgements.
    expect(ownerWraps(await ana.drain())).toEqual([])
    // A computer of Ana's that connects another day is sent both, and its own opens to the node's key.
    const later = await device(anaLaptop)
    later.send(followOf(2, 0))
    const sent = ownerWraps(await later.drain())
    expect(sent).toEqual([forAna.wrap, forLaptop.wrap])
    expect(Buffer.from(openOwnerWrap(sent[1], anaLaptop.seed, room) ?? []).toString('hex')).toBe(Buffer.from(tripPlan.seed).toString('hex'))
    expect(Buffer.from(openOwnerWrap(sent[0], anaPerson.seed, room) ?? []).toString('hex')).toBe(Buffer.from(tripPlan.seed).toString('hex'))
  })

  it('sends no member one, when the member follows, when one is put, or after the member is removed', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    expect(await ana.ask(ownerWrapOf(anaPerson.key, 'person'))).toMatchObject({ type: 'ack' })
    const bea = await device(beaLaptop)
    bea.send(followOf(0, 0))
    const heard = await bea.drain()
    expect(heard.map((m) => m.type)).toEqual(['control', 'control', 'caught-up', 'needs-wrap'])
    expect(JSON.stringify(heard)).not.toContain('owner-wrap')
    expect(await ana.ask(ownerWrapOf(anaLaptop.key, 'device'))).toMatchObject({ type: 'ack' })
    expect(await bea.drain()).toEqual([])
    const removal = makeMemberRemoval(tripPlan.seed, { person: beaPerson.key, seq: 9, at: AT + 10 * 60_000 })
    expect(await ana.ask({ type: 'put-control', id: nextId(), room, control: removal })).toMatchObject({ type: 'ack', n: 3 })
    await bea.next('control')
    // Removed, Bea's computer is refused the room, and hears with the refusal only her grant and her removal.
    const removed = await device(beaLaptop)
    removed.send(followOf(0, 0))
    expect((await removed.drain()).map((m) => m.type)).toEqual(['control', 'control', 'error'])
    expect(await ana.ask(ownerWrapOf(anaLaptop.key, 'device'))).toMatchObject({ type: 'ack' })
    expect(await removed.drain()).toEqual([])
    expect(await bea.drain()).toEqual([])
  })

  it('takes one only from the owner’s devices, signed by the room’s key, and for no person but the owner', async () => {
    const ana = await start()
    await openRoom(ana, 'edit')
    const bea = await device(beaLaptop)
    const cai = await device(caiLaptop)
    // A member who somehow made one, and a stranger, are refused before the document is read.
    expect(await bea.ask(ownerWrapOf(beaPerson.key, 'person'))).toMatchObject({ type: 'error', code: 'not-allowed' })
    expect(await cai.ask(ownerWrapOf(caiLaptop.key, 'device'))).toMatchObject({ type: 'error', code: 'not-allowed' })
    // Signed by another key than the room's: the message's own shape holds its issuer to the room.
    expect(await ana.ask(ownerWrapOf(anaPerson.key, 'person', caiPerson))).toMatchObject({ type: 'error', code: 'malformed' })
    const good = ownerWrapOf(anaPerson.key, 'person')
    expect(await ana.ask({ ...good, id: nextId(), wrap: { ...good.wrap, subject: anaLaptop.key } })).toMatchObject({ type: 'error', code: 'bad-document' })
    // The node's key never wraps itself for a person who is not the owner, a member included.
    expect(await ana.ask(ownerWrapOf(beaPerson.key, 'person'))).toMatchObject({ type: 'error', code: 'bad-document' })
    expect(await ana.ask({ ...good, id: nextId(), room: caiPerson.key })).toMatchObject({ type: 'error', code: 'malformed' })
    expect(await ana.ask(ownerWrapOf(anaPerson.key, 'person', tripPlan, 'ee'.repeat(32)))).toMatchObject({ type: 'error', code: 'malformed' })
    expect(relay.store.ownerWraps(room)).toEqual([])
    // It is no control document either: the log takes none.
    const asControl: Record<string, unknown> = { type: 'put-control', id: nextId(), room, control: good.wrap }
    ana.send(asControl)
    expect(await ana.next('error')).toMatchObject({ code: 'malformed' })
    expect(relay.store.room(room)?.controls).toBe(2)
  })

  it('keeps one for each key, the later in place of the earlier, counts their bytes in the room’s, and adds nothing to the control log', async () => {
    const ana = await start()
    await openRoom(ana)
    const before = relay.store.room(room)
    const first = ownerWrapOf(anaLaptop.key, 'device')
    expect(await ana.ask(first)).toMatchObject({ type: 'ack' })
    const size = Buffer.byteLength(JSON.stringify(first.wrap))
    expect(relay.store.room(room)).toMatchObject({ controls: 1, records: 0, bytes: (before?.bytes ?? 0) + relay.store.ownerWrapBytes(room, anaLaptop.key) })
    expect(Math.abs(relay.store.ownerWrapBytes(room, anaLaptop.key) - size)).toBeLessThan(8)
    const second = ownerWrapOf(anaLaptop.key, 'device')
    expect(second.wrap.box).not.toBe(first.wrap.box)
    expect(await ana.ask(second)).toMatchObject({ type: 'ack' })
    expect(await ana.ask(ownerWrapOf(anaPerson.key, 'person'))).toMatchObject({ type: 'ack' })
    expect(relay.store.ownerWraps(room)).toHaveLength(2)
    expect(relay.store.room(room)?.bytes).toBe(
      (before?.bytes ?? 0) + relay.store.ownerWrapBytes(room, anaLaptop.key) + relay.store.ownerWrapBytes(room, anaPerson.key),
    )
    ana.send(followOf(0, 0))
    const heard = await ana.drain()
    expect(heard.filter((m) => m.type === 'control')).toHaveLength(1)
    expect(ownerWraps(heard).map((wrap) => wrap.box)).toContain(second.wrap.box)
    expect(ownerWraps(heard).map((wrap) => wrap.box)).not.toContain(first.wrap.box)
  })

  it('refuses one for a room that is not open, and one that would take the room past its bytes', async () => {
    const ana = await start({ ALEPH_RELAY_MAX_ROOM_BYTES: '1100' })
    expect(await ana.ask(ownerWrapOf(anaPerson.key, 'person'))).toMatchObject({ type: 'error', code: 'unknown-room' })
    await openRoom(ana)
    expect(await ana.ask(ownerWrapOf(anaPerson.key, 'person'))).toMatchObject({ type: 'ack' })
    expect(await ana.ask(ownerWrapOf(anaLaptop.key, 'device'))).toMatchObject({ type: 'error', code: 'room-full' })
    // A wrap for the key that has one takes its place and no more room.
    expect(await ana.ask(ownerWrapOf(anaPerson.key, 'person'))).toMatchObject({ type: 'ack' })
    expect(relay.store.ownerWraps(room)).toHaveLength(1)
  })
})

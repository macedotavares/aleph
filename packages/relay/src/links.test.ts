// Who comes into a room by a link, over real sockets (docs/plans/network-2-links.md, The link's keys and documents).
// Ana owns the node, Cai and Dan come by the link, and Bea is someone Ana names. Every value is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  linkKeysOf,
  linkSecretOf,
  makeEpoch,
  makeLinkAnswer,
  makeLinkJoin,
  makeMemberGrant,
  makeMemberLeave,
  makeMemberRemoval,
  makeNodeAudience,
  nodeLinkOf,
  rosterOf,
  sealForLink,
  type AudienceInput,
} from '@aleph/identity'
import type { NodeAudienceDoc, PublicKeyHex, RelayServerMessage, RoomControl } from '@aleph/shared'
import { afterEach, describe, expect, it } from 'vitest'
import { anaDesktop, bea, beaLaptop, cai, caiLaptop, dan, danLaptop, tripPlan, type Device } from './test-support/parties.js'
import {
  AT,
  connect,
  EPOCH_KEY,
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
const node = tripPlan.seed
let relay: TestRelay
const relays: TestRelay[] = []
const clients: Client[] = []
const folders: string[] = []

afterEach(async () => {
  for (const client of clients.splice(0)) client.close()
  for (const one of relays.splice(0)) await one.close()
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

async function device(as: Device): Promise<Client> {
  const client = await connect(relay, as)
  clients.push(client)
  return client
}
async function start(options: Parameters<typeof startTestRelay>[0] = {}): Promise<void> {
  relay = await startTestRelay(options)
  relays.push(relay)
}

const put = (client: Client, control: RoomControl, joins?: number): Promise<RelayServerMessage> =>
  client.ask({ type: 'put-control', id: nextId(), room, control, ...(joins === undefined ? {} : { joins }) })
/** An epoch of the room's, started from Ana's desktop with its key wrapped for them. */
const putEpoch = (client: Client, epoch: number, seq: number): Promise<RelayServerMessage> =>
  client.ask({ type: 'put-control', id: nextId(), room, control: makeEpoch(node, { epoch, seq, at: AT }), wraps: [epochWrap(epoch)] })
const edits = (number: number): AudienceInput => ({ audience: 'link-edit', link: nodeLinkOf(node, number) })
const views = (number: number): AudienceInput => ({ audience: 'link-view', link: nodeLinkOf(node, number) })
const people: AudienceInput = { audience: 'people' }
const audience = (turn: number, seq: number, opens: AudienceInput, keeps: PublicKeyHex[] = [], after = turn - 1): NodeAudienceDoc =>
  makeNodeAudience(node, { opens, turn, after, keeps, seq, at: AT + seq * 60_000 })
const join = (who: Device, turn = 1, number = 1) => makeLinkJoin({ room, turn, at: AT }, linkKeysOf(linkSecretOf(node, number), room).seed, who.seed, who.proof)
const removal = (person: PublicKeyHex, seq: number) => makeMemberRemoval(node, { person, seq, at: AT + seq * 60_000 })
const leave = (who: Device, stay: number) => makeMemberLeave({ room, grant: stay, at: AT }, who.seed, who.proof)
const TAKEN = { type: 'ack' }
const refused = (code: string) => ({ type: 'error', code })
const typesOf = (messages: readonly RelayServerMessage[]) => messages.map((message) => message.type).filter((type) => type !== 'needs-wrap')
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

/** Ana's room, which whoever has link 1 may edit, as statement 1 of its key. */
async function openByLink(env: Record<string, string> = {}): Promise<Client> {
  await start({ env })
  const ana = await device(anaDesktop)
  expect(await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })).toMatchObject(TAKEN)
  expect(await put(ana, audience(1, 1, edits(1)))).toMatchObject(TAKEN)
  return ana
}

describe('someone with the link', () => {
  it('joins, follows and writes with the owner away, and the others in the room hear of it', async () => {
    const ana = await openByLink()
    ana.close()
    await ana.closed
    const atCai = await device(caiLaptop)
    atCai.send(followOf(0, 0))
    expect(await atCai.next('error')).toMatchObject({ code: 'not-allowed' })
    expect(await put(atCai, join(caiLaptop))).toMatchObject({ type: 'ack', n: 3 })
    atCai.send(followOf(0, 0))
    expect(await atCai.next('caught-up')).toMatchObject({ control: { n: 3 } })
    expect(await atCai.ask(recordOf(caiLaptop, bytes('Bring the map')))).toMatchObject(TAKEN)
    const atDan = await device(danLaptop)
    expect(await put(atDan, join(danLaptop))).toMatchObject(TAKEN)
    expect((await atCai.drain()).some((m) => m.type === 'control' && 'join' in m.control)).toBe(true)
  })

  it('is taken once, by the link that opens the node now, for the person whose computer asks', async () => {
    const ana = await openByLink()
    const atCai = await device(caiLaptop)
    expect(await put(atCai, join(danLaptop))).toMatchObject(refused('not-allowed'))
    expect(await put(atCai, join(caiLaptop, 1, 2))).toMatchObject(refused('bad-document'))
    expect(await put(atCai, join(caiLaptop, 2))).toMatchObject(refused('stale-turn'))
    const once = join(caiLaptop)
    expect(await put(atCai, once)).toMatchObject({ type: 'ack', n: 3 })
    expect(await put(atCai, once)).toMatchObject({ type: 'ack', n: 3 })
    const again = makeLinkJoin({ room, turn: 1, at: AT + 60_000 }, linkKeysOf(linkSecretOf(node, 1), room).seed, caiLaptop.seed, caiLaptop.proof)
    expect(await put(atCai, again)).toMatchObject(refused('already-member'))
    expect(await put(ana, audience(2, 2, views(1)))).toMatchObject(TAKEN)
    expect(await put(await device(danLaptop), join(danLaptop, 2))).toMatchObject(refused('not-allowed'))
  })

  it('has no second place in one opening, after a removal or a leave, and has one in the next', async () => {
    const ana = await openByLink()
    const [atCai, atDan] = [await device(caiLaptop), await device(danLaptop)]
    await put(atCai, join(caiLaptop))
    await put(atDan, join(danLaptop))
    expect(await put(ana, removal(cai.key, 2))).toMatchObject(TAKEN)
    expect(await put(atDan, leave(danLaptop, 1))).toMatchObject(TAKEN)
    const later = (who: Device) => makeLinkJoin({ room, turn: 1, at: AT + 60_000 }, linkKeysOf(linkSecretOf(node, 1), room).seed, who.seed, who.proof)
    expect(await put(atCai, later(caiLaptop))).toMatchObject(refused('not-allowed'))
    expect(await put(atDan, later(danLaptop))).toMatchObject(refused('not-allowed'))
    expect(await put(ana, audience(2, 3, edits(2)))).toMatchObject(TAKEN)
    expect(await put(atCai, join(caiLaptop, 2, 2))).toMatchObject(TAKEN)
  })

  it('counts toward the link’s own limit also once they left, and a new opening counts anew', async () => {
    const ana = await openByLink({ ALEPH_RELAY_MAX_JOINED: '1' })
    const [atCai, atDan] = [await device(caiLaptop), await device(danLaptop)]
    await put(atCai, join(caiLaptop))
    await put(atCai, leave(caiLaptop, 1))
    expect(await put(atDan, join(danLaptop))).toMatchObject(refused('too-many-joined'))
    await put(ana, audience(2, 2, edits(2)))
    expect(await put(atDan, join(danLaptop, 2, 2))).toMatchObject(TAKEN)
  })

  it('takes no place among the people the owner names, and their request to join is answered by it', async () => {
    const ana = await openByLink({ ALEPH_RELAY_MAX_MEMBERS: '2' })
    const atCai = await device(caiLaptop)
    await atCai.ask(knockOf(caiLaptop, 'Cai'))
    await put(atCai, join(caiLaptop))
    expect(relay.store.knocks(room)).toEqual([])
    expect(await put(ana, grantOf(bea.key, 'view', 2))).toMatchObject(TAKEN)
    expect(await put(ana, grantOf(dan.key, 'view', 3))).toMatchObject(refused('too-many-members'))
    // Naming someone who came by the link takes one of those places.
    const named = makeMemberGrant(node, { person: cai.key, role: 'view', seq: 4, changes: 1, at: AT })
    expect(await put(ana, named)).toMatchObject(refused('too-many-members'))
  })

  it('is named by a grant that says which stay goes on', async () => {
    const ana = await openByLink()
    await put(await device(caiLaptop), join(caiLaptop))
    expect(await put(ana, grantOf(cai.key, 'view', 2))).toMatchObject(refused('already-member'))
    expect(await put(ana, makeMemberGrant(node, { person: cai.key, role: 'view', seq: 3, changes: 1, at: AT }))).toMatchObject(TAKEN)
  })
})

describe('the audience', () => {
  it('follows the one that holds, so of two computers that decide at once the first holds', async () => {
    const ana = await openByLink()
    expect(await put(ana, audience(2, 2, people))).toMatchObject(TAKEN)
    expect(await put(ana, audience(2, 3, edits(2)))).toMatchObject(refused('stale-turn'))
    expect(await put(ana, audience(5, 4, edits(2), [], 1))).toMatchObject(refused('stale-turn'))
    // The turn may skip ahead, past one the instance holds.
    expect(await put(ana, audience(9, 5, edits(2), [], 2))).toMatchObject(TAKEN)
  })

  it('is the owner’s to put, and is refused once where someone joined that its computer hadn’t heard of', async () => {
    const ana = await openByLink()
    const atCai = await device(caiLaptop)
    await put(atCai, join(caiLaptop))
    const closing = audience(2, 2, people)
    expect(await put(atCai, closing)).toMatchObject(refused('not-allowed'))
    expect(await put(ana, closing, 0)).toMatchObject(refused('more-joined'))
    expect(await put(ana, closing, 1)).toMatchObject(TAKEN)
  })

  it('can be closed with no count, however many join meanwhile', async () => {
    const ana = await openByLink()
    await put(await device(caiLaptop), join(caiLaptop))
    expect(await put(ana, audience(2, 2, people))).toMatchObject(TAKEN)
  })

  it('ends the place of whoever it doesn’t keep: they hear it, follow no more, and are handed it again when they ask', async () => {
    const ana = await openByLink()
    const [atCai, atDan] = [await device(caiLaptop), await device(danLaptop)]
    for (const [at, who] of [
      [atCai, caiLaptop],
      [atDan, danLaptop],
    ] as const) {
      await put(at, join(who))
      at.send(followOf(0, 0))
      await at.next('caught-up')
    }
    await atCai.drain()
    await atDan.drain()
    expect(await put(ana, audience(2, 2, people, [dan.key]))).toMatchObject(TAKEN)
    expect(typesOf(await atCai.drain())).toEqual(['control'])
    expect(await ana.ask(recordOf(anaDesktop, bytes('After the closing')))).toMatchObject(TAKEN)
    expect(typesOf(await atDan.drain())).toEqual(['control', 'record'])
    expect(typesOf(await atCai.drain())).toEqual([])
    expect(await atCai.ask(recordOf(caiLaptop, bytes('Still here?')))).toMatchObject(refused('not-allowed'))

    atCai.send(followOf(3, 0))
    const heard = await atCai.drain()
    expect(typesOf(heard)).toEqual(['control', 'error'])
    expect(heard[0]).toMatchObject({ n: 5, control: { purpose: 'node-audience', turn: 2 } })
    // From the start, what they are handed says the same of them as the whole log does.
    atCai.send(followOf(0, 0))
    const handed = (await atCai.drain()).flatMap((m) => (m.type === 'control' ? [m.control] : []))
    expect(handed.map((control) => ('join' in control ? 'join' : 'purpose' in control ? control.purpose : ''))).toEqual([
      'node-audience',
      'join',
      'node-audience',
    ])
    const theirs = (docs: readonly unknown[]) => rosterOf(room, [openOf(), ...docs], { removals: [] })?.members.find(({ person }) => person === cai.key)
    expect([theirs(handed.slice(0, 2))?.seq, theirs(handed)]).toEqual([1, undefined])
  })

  it('is told to nobody who was never in the room', async () => {
    await openByLink()
    const atBea = await device(beaLaptop)
    atBea.send(followOf(0, 0))
    expect(typesOf(await atBea.drain())).toEqual(['error'])
  })
})

describe('the link’s answer', () => {
  const box = sealForLink(linkKeysOf(linkSecretOf(node, 1), room).live, EPOCH_KEY)
  const answer = (to: NodeAudienceDoc, seq: number, epoch = 0, number = 1) => {
    const held = rosterOf(room, [openOf(), to], { removals: [] })?.audience
    if (held === undefined) throw new Error('no audience')
    return makeLinkAnswer(node, { to: held, opens: { opens: 'live', link: nodeLinkOf(node, number), relay: 'wss://relay.example', epoch, box }, seq, at: AT })
  }

  it('is taken for the audience that holds, by its link, and under the room’s own key', async () => {
    const ana = await openByLink()
    const first = audience(1, 1, edits(1))
    expect(await put(ana, answer(first, 2))).toMatchObject(TAKEN)
    expect(await put(ana, answer(first, 3, 1))).toMatchObject(refused('stale-turn'))
    expect(await put(ana, answer(first, 3, 0, 2))).toMatchObject(refused('stale-turn'))
    expect(await putEpoch(ana, 1, 4)).toMatchObject(TAKEN)
    expect(await put(ana, answer(first, 5, 0))).toMatchObject(refused('stale-turn'))
    expect(await put(ana, answer(first, 5, 1))).toMatchObject(TAKEN)
    await put(ana, audience(2, 6, people))
    expect(await put(ana, answer(first, 7, 1))).toMatchObject(refused('stale-turn'))
  })
})

describe('a full room', () => {
  it('leaves its last part to the owner, who can close the link and change the key', async () => {
    const ana = await openByLink({ ALEPH_RELAY_MAX_ROOM_BYTES: '20000' })
    const atCai = await device(caiLaptop)
    await put(atCai, join(caiLaptop))
    let last: RelayServerMessage = await atCai.ask(recordOf(caiLaptop, new Uint8Array(1000)))
    for (let i = 0; i < 20 && last.type === 'ack'; i++) last = await atCai.ask(recordOf(caiLaptop, new Uint8Array(1000)))
    expect(last).toMatchObject(refused('room-full'))
    expect(await put(await device(danLaptop), join(danLaptop))).toMatchObject(refused('room-full'))
    expect(await put(ana, audience(2, 2, people))).toMatchObject(TAKEN)
    expect(await putEpoch(ana, 1, 3)).toMatchObject(TAKEN)
  })
})

describe('a relay put back to an older copy', () => {
  it('takes back the audiences and the joins it lost, in any order of the audiences, and a closing holds again', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'aleph-links-'))
    folders.push(folder)
    await start({ file: path.join(folder, 'relay.db') })
    const ana = await device(anaDesktop)
    await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })
    const copy = path.join(folder, 'copy.db')
    await relay.store.copyTo(copy)
    const [first, closing] = [audience(1, 1, edits(1)), audience(2, 2, people, [dan.key])]
    await put(ana, first)
    await put(await device(caiLaptop), join(caiLaptop))
    const joined = join(danLaptop)
    const atDan = await device(danLaptop)
    await put(atDan, joined)
    await put(ana, closing)
    await start({ file: copy })
    const again = await device(danLaptop)
    const back = (...controls: RoomControl[]) => again.ask({ type: 'put-back', id: nextId(), room, controls })
    // A join means nothing before its audience is back, so alone it makes nobody a member.
    expect(await back(joined)).toMatchObject(refused('not-allowed'))
    expect(await back(closing, first, joined, join(caiLaptop))).toMatchObject(TAKEN)
    const roster = rosterOf(
      room,
      relay.store.controls(room, 0).map(({ document }) => JSON.parse(new TextDecoder().decode(document)) as unknown),
      { removals: [] },
    )
    expect([roster?.audience?.audience, roster?.members.map(({ person }) => person)]).toEqual(['people', [anaDesktop.person, dan.key]])
    const atCai = await device(caiLaptop)
    expect(
      await put(atCai, makeLinkJoin({ room, turn: 1, at: AT + 60_000 }, linkKeysOf(linkSecretOf(node, 1), room).seed, caiLaptop.seed, caiLaptop.proof)),
    ).toMatchObject(refused('not-allowed'))
  })
})

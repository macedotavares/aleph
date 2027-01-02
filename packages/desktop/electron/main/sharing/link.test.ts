// What a shared node's private link opens, kept in step by its owner's computers (docs/plans/network-2-links.md, 2b,
// The link's keys and documents), over the real relay and the real instance. Ana owns the trip plan, on a desktop and
// a laptop, and Cai comes by its link. The owner's word on who can open the node is signed here as the Share window
// will have it signed, and what follows from it is the computers' own to do. Every name is invented.

import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  canonicalJson,
  isRoomOf,
  linkKeysOf,
  linkPartOf,
  linkSecretOf,
  makeLinkAnswer,
  makeLinkJoin,
  makeNodeAudience,
  nextTurn,
  nodeLinkOf,
  openLinkBox,
  rosterOf,
  sealForLink,
  signHandleClaim,
  signLinkKeep,
  type AudienceInput,
} from '@aleph/identity'
import { parseLinkPart, type LinkAnswer, type PublicKeyHex, type RoomControl, type RoomOpen } from '@aleph/shared'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, connect, nextId, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { clientFor } from '../published/client.js'
import type { PublicNodes } from './audience.js'
import type { LiveNode } from './node.js'
import { say, signedNext } from './network.js'
import { live } from './test-endings.js'
import {
  EMPTY_WORKSPACE,
  member,
  removeRoots,
  copiedWorkspace,
  testActor,
  TRIP,
  TRIP_WORKSPACE,
  until,
  type Member,
  type MemberOptions,
} from './test-support.js'

const roots: string[] = []
const members: Member[] = []
let relay: TestRelay
let server: ScratchInstance
/** What each request to the instance was, in order, and whether it answers. */
let asked: string[]
let reach: (call: number) => boolean

/** What Ana's computers ask the instance with. A request it can't be reached for fails as one out of reach does. */
const send: typeof fetch = async (url, init) => {
  const { pathname } = new URL(url instanceof Request ? url.url : String(url))
  if (pathname.includes('/links/')) {
    if (!reach(asked.length + 1)) throw new TypeError('the instance is out of reach')
    asked.push(typeof init?.body === 'string' ? (JSON.parse(init.body) as { answer: LinkAnswer }).answer.opens : 'read')
  }
  return fetch(url, init)
}
/** What the tests ask it with, which always reaches it. */
const client = () => clientFor(server.domain, fetch)

beforeAll(async () => {
  server = await startScratchInstance({ registration: 'open' })
})
afterAll(() => server.stop())

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  asked = []
  reach = () => true
  relay = await startTestRelay()
  await server.restart({ registration: 'open', wipe: true })
  const body = signHandleClaim({ name: 'ana', domain: server.domain, author: ana.key, claimedAt: AT }, anaDesktop.seed, anaDesktop.proof)
  expect(await client().claimHandle({ params: { name: 'ana' }, body })).toMatchObject({ ok: true })
})

afterEach(async () => {
  for (const one of members.splice(0)) await one.close()
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function computer(options: Partial<MemberOptions> & Pick<MemberOptions, 'actor'>): Member {
  const made = member({
    relay: relay.address,
    text: EMPTY_WORKSPACE,
    clock: () => Date.now(),
    roots,
    instance: { fetch: send, home: server.domain },
    ...options,
  })
  members.push(made)
  return made
}

const desktopOf = (options: Partial<MemberOptions> = {}): Member =>
  computer({ actor: testActor(ana, anaDesktop, 'Ana Lima', { devices: () => [anaLaptop.key] }), ...options })

/** Ana's trip plan, shared from their desktop. */
async function shared(options: Partial<MemberOptions> = {}): Promise<Member> {
  const a = desktopOf({ text: TRIP_WORKSPACE, ...options })
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  await until('the log is whole', () => live(a).caughtUp && live(a).state.pending.length === 0 && live(a).state.seeded)
  return a
}

/** Ana's laptop, over a copy of the folder the desktop wrote, once it holds the node's key. */
async function laptopOf(first: Member): Promise<Member> {
  const l = computer({ actor: testActor(ana, anaLaptop, 'Ana Lima'), workspace: copiedWorkspace(first, roots), writes: () => false })
  await l.service.settle()
  await until('the laptop holds the node’s key', () => (l.service.peek(TRIP)?.keys.node ?? null) !== null && live(l).caughtUp)
  return l
}

/** The same computer started again over its workspace. */
async function again(one: Member): Promise<Member> {
  const workspace = { root: one.root, folder: one.folder, indexDir: one.indexDir, db: one.db, ctx: one.ctx }
  await one.service.stop()
  members.splice(members.indexOf(one), 1)
  const next = computer({ actor: one.actor, text: '', workspace })
  await next.service.settle()
  return next
}

const seedOf = (node: LiveNode): Uint8Array => {
  if (node.keys.node === null) throw new Error('this computer holds no key of the node')
  return node.keys.node
}
const linkEdit = (node: LiveNode, number: number): AudienceInput => ({ audience: 'link-edit', link: nodeLinkOf(seedOf(node), number) })

/** Ana says who can open the node, keeping the people `keeps` names of those who came by the link. */
function decide(node: LiveNode, opens: AudienceInput, keeps: PublicKeyHex[] = []): void {
  say(node, makeNodeAudience(seedOf(node), { opens, keeps, ...nextTurn(node.said()), ...signedNext(node) }))
}

/** The content key someone with the node's link number `number` gets from the instance, or why they get none. */
async function opened(node: LiveNode, number: number): Promise<Uint8Array | string> {
  const found = await client().readLink({ params: { person: ana.key, node: TRIP } })
  if (!found.ok) return found.code
  const { open, answer } = found.value
  const part = parseLinkPart(linkPartOf(seedOf(node), number))
  if (part === null || !isRoomOf(part, open.issuer)) return 'another room'
  if (answer.opens !== 'live') return answer.opens
  return openLinkBox(linkKeysOf(part.secret, open.issuer).live, answer.box) ?? 'no key'
}
const keyNow = (node: LiveNode): Uint8Array | undefined => node.keys.epochs.get(node.roster()?.epoch ?? -1)
const opensNow = async (node: LiveNode, number: number): Promise<boolean> => {
  const [key, now] = [await opened(node, number), keyNow(node)]
  return typeof key !== 'string' && now !== undefined && Buffer.from(key).equals(Buffer.from(now))
}
/** The answers in the room's log, by what each opens. */
const answers = (node: LiveNode): string[] =>
  node.state.controls.flatMap(({ control }) => ('purpose' in control && control.purpose === 'link-answer' ? [control.opens] : []))

/** Cai joins by link number `number`, under the turn that holds. */
async function caiJoins(node: LiveNode, number: number): Promise<void> {
  const line = await connect(relay, caiLaptop)
  const { room } = node
  const seed = linkKeysOf(linkSecretOf(seedOf(node), number), room).seed
  const join = makeLinkJoin({ room, turn: node.roster()?.audience?.turn ?? 0, at: AT }, seed, caiLaptop.seed, caiLaptop.proof)
  expect(await line.ask({ type: 'put-control', id: nextId(), room, control: join })).toMatchObject({ type: 'ack' })
  line.close()
}
/** Whether the log holds the key of epoch 0 wrapped for `device`. */
const wrapped = (node: LiveNode, device: PublicKeyHex): boolean => node.log.some(({ control }) => 'wrap' in control && control.wrap.to === device)
const isIn = (node: LiveNode, person: PublicKeyHex): boolean => node.roster()?.members.some((one) => one.person === person) === true

describe('a link that edits', () => {
  it('opens the live node from the instance, with every computer of Ana’s off, and nothing for another link', async () => {
    const a = await shared()
    const node = live(a)
    expect(asked).toEqual([])
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    a.offline()
    expect(await opensNow(node, 1)).toBe(true)
    expect(await opened(node, 2)).toBe('no key')
    expect(answers(node)).toEqual(['live'])
  })

  it('asks the instance nothing more while nothing changes, and looks once at the next start', async () => {
    const a = await shared()
    decide(live(a), linkEdit(live(a), 1))
    await until('the instance opens the node', () => opensNow(live(a), 1))
    await live(a).idle()
    const { length } = asked
    a.window(TRIP).type(TRIP, 0, 'The ')
    await until('the words are sent', () => live(a).unsent.count() === 0 && live(a).state.sent !== undefined)
    await live(a).idle()
    expect(asked).toHaveLength(length)
    const next = await again(a)
    await until('the instance is asked', () => asked.length > length)
    await until('the log is whole', () => live(next).caughtUp)
    await live(next).idle()
    expect(answers(live(next))).toEqual(['live'])
  })

  it('has the new key each time the room’s key changes', async () => {
    const a = await shared()
    const node = live(a)
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    await caiJoins(node, 1)
    await until('Ana’s desktop hears of Cai', () => isIn(node, cai.key))
    const before = keyNow(node)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: cai.key })).toMatchObject({ ok: true })
    await until('the room has a new key', () => keyNow(node) !== undefined && keyNow(node) !== before)
    await until('the link has it', () => opensNow(node, 1))
  })
})

describe('a link that closes', () => {
  it('opens nothing at the instance, ends the place of whoever isn’t kept, and changes the key they had', async () => {
    const a = await shared()
    const node = live(a)
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    await caiJoins(node, 1)
    await until('Ana’s desktop hears of Cai', () => isIn(node, cai.key))
    const before = keyNow(node)
    decide(node, { audience: 'people' })
    await until('the link opens nothing', async () => (await opened(node, 1)) === 'not-found')
    await until('the room has a new key', () => node.roster()?.epoch === 1)
    await node.idle()
    expect(isIn(node, cai.key)).toBe(false)
    expect(keyNow(node)).not.toEqual(before)
    await until('the new key has its checkpoint', () => relay.store.checkpoint(node.room)?.epoch === 1)
    expect(node.roster()?.epoch).toBe(1)
  })

  it('changes the key once more when someone kept from it loses their place later', async () => {
    const a = await shared()
    const node = live(a)
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    await caiJoins(node, 1)
    await until('Ana’s desktop hears of Cai', () => isIn(node, cai.key))
    decide(node, { audience: 'people' }, [cai.key])
    await until('the room has a new key', () => node.roster()?.epoch === 1)
    expect(isIn(node, cai.key)).toBe(true)
    await until('everything is sent', () => node.state.pending.length === 0)
    decide(node, { audience: 'people' })
    await until('the room has another', () => node.roster()?.epoch === 2)
    expect(isIn(node, cai.key)).toBe(false)
  })

  it('closes at the instance once it is reached again, and changes the key meanwhile', async () => {
    const a = await shared()
    const node = live(a)
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    reach = () => false
    decide(node, { audience: 'people' })
    await until('the room has a new key', () => node.roster()?.epoch === 1)
    expect(await opened(node, 1)).not.toBe('not-found')
    reach = () => true
    await until('the link opens nothing', async () => (await opened(node, 1)) === 'not-found')
  })
})

describe('a reset', () => {
  /** What holds once a reset from link 1 to link 2 is finished, whoever finished it. */
  async function finished(node: LiveNode): Promise<void> {
    await until('the new link opens the node', () => opensNow(node, 2))
    expect(await opened(node, 1)).toBe('no key')
    await until('everything is sent', () => node.state.pending.length === 0)
    const roster = node.roster()
    expect(roster?.audience?.link?.number).toBe(2)
    expect(isIn(node, cai.key)).toBe(true)
    // No answer for link 1 carries the key the room has now.
    const old = node.state.controls.flatMap(({ control }) =>
      'purpose' in control && control.purpose === 'link-answer' && control.opens === 'live' && control.link.number === 1 ? [control.epoch] : [],
    )
    expect(Math.max(...old)).toBeLessThan(roster?.epoch ?? 0)
  }

  /** Ana's desktop with link 1 open and Cai in by it. */
  async function opened1(options: Partial<MemberOptions> = {}): Promise<Member> {
    const a = await shared(options)
    const node = live(a)
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    await caiJoins(node, 1)
    await until('Ana’s desktop hears of Cai', () => isIn(node, cai.key))
    await node.idle()
    return a
  }

  it('closes the old link at the instance before the new one opens there, and keeps who it names', async () => {
    const a = await opened1()
    asked = []
    decide(live(a), linkEdit(live(a), 2), [cai.key])
    await finished(live(a))
    expect(asked.find((opens) => opens !== 'read')).toBe('nothing')
    expect(asked.at(-1)).toBe('live')
  })

  // Each acknowledgement the relay gives the reset, its audience first, is a place the desktop can stop at.
  it.each([1, 2, 3, 4, 5, 6, 7])('stopped after the relay took %i of its documents, is finished by the next start', async (stop) => {
    let acks: number | null = null
    const a = await opened1({
      hears: (message) => {
        if (acks === null || (message as { type?: string }).type !== 'ack') return [message]
        acks += 1
        // The document that reached the relay as the computer stopped is there, and its answer is lost.
        if (acks < stop) return [message]
        reach = () => false
        a.offline()
        return []
      },
    })
    acks = 0
    decide(live(a), linkEdit(live(a), 2), [cai.key])
    await until('the desktop stopped, or had finished', async () => (acks ?? 0) >= stop || (await opensNow(live(a), 2)))
    reach = () => true
    await finished(live(await again(a)))
    expect(acks).toBeGreaterThan(0)
  })

  it.each([1, 2, 3, 4])('stopped at request %i to the instance, is finished by the next start', async (stop) => {
    const a = await opened1()
    asked = []
    reach = (call) => call < stop
    decide(live(a), linkEdit(live(a), 2), [cai.key])
    await until('the desktop did what it could', () => live(a).roster()?.epoch === 1 && live(a).state.pending.length === 0)
    await live(a).idle()
    const workspace = a
    await a.service.stop()
    reach = () => true
    await finished(live(await again(workspace)))
    expect(asked.at(-1)).toBe('live')
  })

  it.each([1, 3, 5])('stopped after the relay took %i of its documents, is finished by Ana’s laptop', async (stop) => {
    let acks: number | null = null
    const a = await opened1({
      hears: (message) => {
        if (acks === null || (message as { type?: string }).type !== 'ack') return [message]
        acks += 1
        if (acks < stop) return [message]
        reach = () => false
        a.offline()
        return []
      },
    })
    const l = await laptopOf(a)
    // Every wrap the laptop was owed is sent, so that the next document the relay takes is the reset's first.
    await until('the desktop owes nothing', () => live(a).state.pending.length === 0 && wrapped(live(a), anaLaptop.key))
    await live(a).idle()
    l.offline()
    acks = 0
    decide(live(a), linkEdit(live(a), 2), [cai.key])
    await until('the desktop stopped', () => (acks ?? 0) >= stop)
    await a.service.stop()
    members.splice(members.indexOf(a), 1)
    reach = () => true
    l.online()
    await finished(live(l))
    expect(l.service.peek(TRIP)?.writing()?.epoch).toBe(live(l).roster()?.epoch)
  })

  it('said by one computer with the other one running, ends the same on both', async () => {
    const a = await opened1()
    const l = await laptopOf(a)
    decide(live(a), linkEdit(live(a), 2), [cai.key])
    await finished(live(a))
    await until('the laptop has the key too', () => opensNow(live(l), 2))
    await Promise.all([live(a).idle(), live(l).idle()])
    expect(live(l).roster()?.epoch).toBe(live(a).roster()?.epoch)
  })
})

describe('a relay put back to a copy from before the link', () => {
  /** What is so once a link that was open, and then closed or reset, holds again. */
  const cases: Array<[string, ((node: LiveNode) => AudienceInput) | null, (node: LiveNode) => Promise<boolean>]> = [
    ['open', null, (node) => opensNow(node, 1)],
    ['closed', () => ({ audience: 'people' }), async (node) => (await opened(node, 1)) === 'not-found'],
    ['reset', (node) => linkEdit(node, 2), async (node) => (await opensNow(node, 2)) && (await opened(node, 1)) === 'no key'],
  ]

  it.each(cases)('keeps the link %s, in the room and at the instance', async (_how, decided, holds) => {
    const a = await shared()
    const node = live(a)
    const folder = mkdtempSync(path.join(tmpdir(), 'aleph-link-relay-'))
    roots.push(folder)
    const file = path.join(folder, 'relay.db')
    await relay.store.copyTo(file)
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    if (decided !== null) decide(node, decided(node))
    await until('the instance follows', () => holds(node))
    await until('everything is sent', () => node.state.pending.length === 0)
    await node.idle()
    const { digest, turn } = node.roster()?.audience ?? {}

    a.offline()
    const { port } = relay
    await relay.close()
    relay = await startTestRelay({ file, port })
    a.online()
    const controls = () => relay.store.controls(node.room, 0).map(({ document }) => JSON.parse(Buffer.from(document).toString('utf8')) as RoomControl)
    await until('the relay has the audience again', () => rosterOf(node.room, controls(), { removals: [] })?.audience?.digest === digest)
    await until('the node has mended', () => live(a).caughtUp && live(a).state.mending === undefined && live(a).state.pending.length === 0)
    await live(a).idle()
    expect(live(a).roster()?.audience).toMatchObject({ digest, turn })
    expect(await holds(live(a))).toBe(true)
  })
})

describe('an instance that stands past the log', () => {
  /** Keeps at the instance what this computer's log never held, as one whose relay went back to an older copy finds it. */
  async function ahead(node: LiveNode, turn: number, seq: number, audience?: string): Promise<void> {
    const seed = seedOf(node)
    const open = node.state.controls
      .map(({ control }) => control)
      .find((control): control is RoomOpen => 'purpose' in control && control.purpose === 'room-open')
    if (open === undefined) throw new Error('the log holds no open')
    const box = sealForLink(linkKeysOf(linkSecretOf(seed, 1), node.room).live, new Uint8Array(32))
    const opens = { opens: 'live' as const, link: nodeLinkOf(seed, 1), relay: node.state.relay, epoch: 0, box }
    const answer = makeLinkAnswer(seed, { to: { turn, digest: audience ?? 'ab'.repeat(32) }, opens, seq, at: AT })
    const body = signLinkKeep({ domain: server.domain, open, answer }, anaDesktop.seed, anaDesktop.proof)
    expect(await client().keepLink({ params: { person: ana.key, node: TRIP }, body })).toMatchObject({ ok: true })
  }

  it('by a higher turn, is closed by the owner’s word said again above it', async () => {
    const a = await shared()
    const node = live(a)
    await ahead(node, 5, 50)
    decide(node, { audience: 'people' })
    // A room whose log never named a link has nothing to compare, so its first link is what finds the instance ahead.
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node by the log’s own answer', () => opensNow(node, 1))
    expect(node.roster()?.audience?.turn).toBe(6)
    decide(node, { audience: 'people' })
    await until('the link opens nothing', async () => (await opened(node, 1)) === 'not-found')
  })

  it('by a higher number in the same turn, takes the log’s answer signed above it', async () => {
    const a = await shared()
    const node = live(a)
    reach = () => false
    decide(node, linkEdit(node, 1))
    await until('the log holds the answer', () => answers(node).length === 1)
    await ahead(node, 1, 90, node.roster()?.audience?.digest)
    reach = () => true
    await until('the instance opens the node', () => opensNow(node, 1))
    expect(node.roster()?.seq).toBeGreaterThan(90)
  })
})

describe('someone who joins while the audience changes', () => {
  it('is kept by an audience signed before this computer heard of them', async () => {
    let page: string | null = null
    const notes: PublicNodes = { on: () => page, read: () => Promise.resolve(page) }
    const held: unknown[] = []
    let holding = false
    const a = await shared({
      publicNodes: notes,
      hears: (message) => {
        const { type, control, code } = message as { type?: string; control?: object; code?: string }
        if (holding && type === 'control' && control !== undefined && 'join' in control) {
          held.push(message)
          return []
        }
        // The relay sent the join before it refused the audience, so the desktop hears them in that order.
        return code === 'more-joined' ? [...held.splice(0), message] : [message]
      },
    })
    const node = live(a)
    decide(node, linkEdit(node, 1))
    await until('the instance opens the node', () => opensNow(node, 1))
    holding = true
    await caiJoins(node, 1)
    page = server.domain
    await a.service.settle()
    await until('everyone can view it', () => node.roster()?.audience?.audience === 'everyone')
    expect(isIn(node, cai.key)).toBe(true)
    expect(node.state.joins_heard ?? {}).toEqual({})
    await until('the link opens nothing', async () => (await opened(node, 1)) === 'not-found')
  })
})

it('says the digest of the audience it answers for', async () => {
  const a = await shared()
  const node = live(a)
  decide(node, linkEdit(node, 1))
  await until('the instance opens the node', () => opensNow(node, 1))
  const found = await client().readLink({ params: { person: ana.key, node: TRIP } })
  expect(found.ok && found.value.answer.audience).toBe(node.roster()?.audience?.digest)
  expect(canonicalJson(found.ok ? found.value.open : null)).toBe(canonicalJson(node.state.controls[0]?.control))
})

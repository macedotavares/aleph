// Everyone in a shared node sees that everyone can view it (docs/plans/network.md,
// rule 4): the owner's computer says so in the room's log once the instance
// holds the page, and says when it is gone. Ana owns the trip plan, on a
// desktop and a laptop, and Bea edits it. What the instance holds is a value
// of the test's, and each of Ana's computers keeps notes of its own, which
// are old until it reads the instance again. Every name is invented.

import { cpSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  linkKeysOf,
  linkSecretOf,
  makeLinkJoin,
  makeMemberGrant,
  makeNodeAudience,
  nextSeq,
  nodeLinkOf,
  rosterOf,
  signBytes,
  signingBytes,
  type AudienceInput,
} from '@aleph/identity'
import type { NodeAudienceDoc } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, connect, nextId, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { openDatabase } from '../db/index.js'
import type { Actor } from '../identity/actor.js'
import { loadWorkspace } from '../org-sync/load.js'
import { readFolderText } from '../org-sync/test-support.js'
import type { PublicNodes } from './audience.js'
import { settleSharedNodes } from './manifest.js'
import { say, signedNext } from './network.js'
import { testInstance } from './test-instance.js'
import {
  EMPTY_WORKSPACE,
  MAPS,
  TEST_INSTANCE,
  TRIP,
  TRIP_WORKSPACE,
  ZONE,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
  type MemberOptions,
} from './test-support.js'

const roots: string[] = []
let relay: TestRelay
const members: Member[] = []
/** The instance the trip plan is public on now, and whether it answers. */
let page: { on: string | null; away: boolean }

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  page = { on: null, away: false }
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members.splice(0)) await one.close()
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

/** One computer's notes of what the instance holds: read again when the service asks, and counted. */
function notes(): PublicNodes & { asked: number; told: () => void } {
  let held = page.on
  const one = {
    asked: 0,
    told: () => {
      held = page.on
    },
    on: () => held,
    read: () => {
      one.asked += 1
      if (page.away) return Promise.resolve(undefined)
      held = page.on
      return Promise.resolve(held)
    },
  }
  return one
}

const instance = testInstance([
  { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
  { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
])

function computer(actor: Actor, options: Partial<MemberOptions>): Member {
  const made = member({ actor, relay: relay.address, text: EMPTY_WORKSPACE, clock: () => Date.now(), roots, instance, ...options })
  members.push(made)
  return made
}

/** Ana's other computer, over a copy of the folder her first one wrote. */
function laptop(first: Member, publicNodes: PublicNodes): Member {
  first.saveFiles()
  const root = mkdtempSync(join(tmpdir(), 'aleph-sharing-'))
  roots.push(root)
  const folder = join(root, 'workspace')
  const indexDir = join(root, 'app', 'workspaces', 'test')
  cpSync(first.folder, folder, { recursive: true })
  mkdirSync(indexDir, { recursive: true })
  const db = openDatabase(indexDir)
  loadWorkspace(db, readFolderText(folder), { zone: ZONE })
  settleSharedNodes(db, folder)
  const workspace = { root, folder, indexDir, db, ctx: { db, requestOrgSync: () => undefined, indexDir, folder, workspace: 'test' } }
  return computer(testActor(ana, anaLaptop, 'Ana Lima'), { workspace, writes: () => false, publicNodes })
}

/** Ana's trip plan on her desktop, with Bea in it. */
async function shared(publicNodes: PublicNodes): Promise<{ a: Member; b: Member }> {
  const a = computer(testActor(ana, anaDesktop, 'Ana Lima', { devices: () => [anaLaptop.key] }), { text: TRIP_WORKSPACE, publicNodes })
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  const b = computer(testActor(bea, beaLaptop, 'Bea Sousa'), {})
  expect(await b.service.join(invited.link)).toEqual({ ok: true })
  await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)
  return { a, b }
}

const everyone = async (one: Member) => (await one.service.nodes())[0]?.everyone
/** The audiences the relay holds in the room's log, in its order. */
const audiences = (one: Member): string[] =>
  relay.store
    .controls(one.service.peek(TRIP)?.state.room ?? '', 0)
    .map((held) => JSON.parse(Buffer.from(held.document).toString('utf8')) as { purpose?: string; audience?: string })
    .flatMap((doc) => (doc.purpose === 'node-audience' ? [String(doc.audience)] : []))

describe('who can open a shared node beside its people', () => {
  it('shows the other people that everyone can view it, with its address, and when that ends', async () => {
    const held = notes()
    const { a, b } = await shared(held)
    expect(await everyone(b)).toBeUndefined()
    expect(held.asked).toBe(0)

    page.on = TEST_INSTANCE
    held.told()
    await a.service.settle()
    await until('Bea sees that everyone can view it, and where', async () => (await everyone(b))?.address === `https://${TEST_INSTANCE}/@ana/${TRIP}`)
    // Nothing of the handle is in the log, which is kept for good.
    expect(JSON.stringify(b.service.peek(TRIP)?.state.controls)).not.toContain('@ana')

    page.on = null
    held.told()
    await a.service.settle()
    await until('Bea sees it end', async () => (await everyone(b)) === undefined)
    expect(audiences(a)).toEqual(['everyone', 'people'])

    // Said already: nothing more is said or asked.
    const { asked } = held
    await a.service.settle()
    await a.service.idle()
    expect(held.asked).toBe(asked)
    expect(audiences(a)).toEqual(['everyone', 'people'])
  })

  it('says nothing while the instance can’t be read, and says it once it can', async () => {
    const held = notes()
    const { a, b } = await shared(held)
    page = { on: TEST_INSTANCE, away: true }
    held.told()
    await a.service.settle()
    await a.service.idle()
    expect(audiences(a)).toEqual([])
    page.away = false
    vi.setSystemTime(AT + 61_000)
    await a.service.settle()
    await until('Bea sees it', async () => (await everyone(b)) !== undefined)
  })

  it('has one word from two of the owner’s computers, the second’s old notes read again before it speaks', async () => {
    const [first, second] = [notes(), notes()]
    const { a, b } = await shared(first)
    const l = laptop(a, second)
    await until('the laptop holds the node’s document', async () => (await l.service.nodes())[0]?.node === TRIP)
    await until('the laptop holds the node’s key', () => (l.service.peek(TRIP)?.keys.node ?? null) !== null)

    page.on = TEST_INSTANCE
    first.told()
    await a.service.settle()
    await until('the laptop reads what the desktop said', () => l.service.peek(TRIP)?.roster()?.everyone !== undefined)
    await until('the laptop read the instance again', () => second.asked > 0)
    await l.service.settle()
    await l.service.idle()
    expect(audiences(a)).toEqual(['everyone'])
    expect(await everyone(b)).toBeDefined()
  })

  it('believes nobody else: a member’s device, or an audience the node’s key didn’t sign, changes nothing', async () => {
    const { a, b } = await shared(notes())
    const node = a.service.peek(TRIP)
    const room = node?.state.room ?? ''
    const body: Omit<NodeAudienceDoc, 'sig'> = {
      v: 1,
      purpose: 'node-audience',
      issuer: room,
      seq: 50,
      turn: 9,
      after: 0,
      keeps: [],
      audience: 'everyone',
      domain: TEST_INSTANCE,
      issued_at: '2026-12-23T10:15:00Z',
    }
    const forged: NodeAudienceDoc = { ...body, sig: signBytes(beaLaptop.seed, signingBytes('node-audience', body)) }
    const line = await connect(relay, beaLaptop)
    const answer = await line.ask({ type: 'put-control', id: nextId(), room, control: forged })
    expect(answer).toMatchObject({ type: 'error' })
    // A relay that hands it over all the same is believed no more.
    const controls = (b.service.peek(TRIP)?.state.controls ?? []).map(({ control }) => control)
    expect(rosterOf(room, [...controls, forged], { removals: [] })?.everyone).toBeUndefined()
    expect(rosterOf(room, [...controls, forged], { removals: [] })?.seq).toBe(nextSeq(b.service.peek(TRIP)?.roster() ?? null, []) - 1)
  })

  describe('a word the relay refuses, since another of the owner’s computers spoke first', () => {
    /** Ana's trip plan, whose link her laptop opened for editing in the room's log. */
    async function openedElsewhere(publicNodes: PublicNodes) {
      const { a } = await shared(publicNodes)
      const node = a.service.peek(TRIP)
      const seed = node?.keys.node
      if (node === null || seed === undefined || seed === null) throw new Error('Ana’s desktop holds no key of the node')
      const { room } = node.state
      const line = await connect(relay, anaLaptop)
      const says = (opens: AudienceInput) => makeNodeAudience(seed, { opens, turn: 1, after: 0, keeps: [], ...signedNext(node) })
      const opened = says({ audience: 'link-edit', link: nodeLinkOf(seed, 1) })
      expect(await line.ask({ type: 'put-control', id: nextId(), room, control: opened })).toMatchObject({ type: 'ack' })
      await until('the desktop hears it', () => node.roster()?.audience?.audience === 'link-edit')
      return { a, node, seed, room, says }
    }

    it('names someone who came by the link meanwhile with the place they have', async () => {
      const { node, seed, room } = await openedElsewhere(notes())
      const line = await connect(relay, caiLaptop)
      const joined = makeLinkJoin({ room, turn: 1, at: AT }, linkKeysOf(linkSecretOf(seed, 1), room).seed, caiLaptop.seed, caiLaptop.proof)
      expect(await line.ask({ type: 'put-control', id: nextId(), room, control: joined })).toMatchObject({ type: 'ack' })
      await until('the desktop hears of Cai', () => node.roster()?.members.some(({ by_link }) => by_link === true) === true)
      const stay = node.roster()?.members.find(({ person }) => person === cai.key)?.seq
      say(node, makeMemberGrant(seed, { person: cai.key, role: 'view', ...signedNext(node) }))
      const named = () =>
        node.state.controls.flatMap(({ control }) =>
          'purpose' in control && control.purpose === 'member-grant' && control.subject === cai.key ? [control] : [],
        )
      await until('the grant is in the log', () => named().length > 0)
      expect(named().map(({ changes }) => changes)).toEqual([stay])
      expect(node.roster()?.members.find(({ person }) => person === cai.key)).toMatchObject({ accepted: true, raised: true })
      expect(node.state.pending).toEqual([])
    })

    it('looks again at who can open the node, and says it after the word that holds', async () => {
      const held = notes()
      const { a, node, says } = await openedElsewhere(held)
      page.on = TEST_INSTANCE
      held.told()
      say(node, says({ audience: 'everyone', domain: TEST_INSTANCE }))
      await until('the audience is in the log', () => node.roster()?.everyone !== undefined)
      expect([audiences(a), node.roster()?.audience?.turn]).toEqual([['link-edit', 'everyone'], 2])
    })
  })
})

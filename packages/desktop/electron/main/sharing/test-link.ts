// Ana's trip plan with a private link, for the tests of what the link opens: the real relay, the real instance, and
// Ana's desktop and laptop. The owner's word on who can open the node is signed here as the Share window will have it
// signed. Every name is invented.

import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  isRoomOf,
  linkKeysOf,
  linkPartOf,
  linkSecretOf,
  makeLinkJoin,
  makeNodeAudience,
  nextTurn,
  nodeLinkOf,
  openLinkBox,
  signHandleClaim,
  type AudienceInput,
} from '@aleph/identity'
import { parseLinkPart, type LinkAnswer, type PublicKeyHex } from '@aleph/shared'
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, connect, nextId, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { clientFor } from '../published/client.js'
import type { LiveNode } from './node.js'
import { say, signedNext } from './owner-word.js'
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

/** What a test of a link runs over: its relay, the instance, the folders to remove and the computers the test closes. */
interface LinkScene {
  relay: TestRelay
  server: ScratchInstance
  roots: string[]
  members: Member[]
  /** What each request to the instance was, in order. */
  asked: string[]
  /** The signature of each answer sent to it, in order. */
  sent: string[]
  /** Whether the instance answers Ana's request number `call`. */
  reach: (call: number) => boolean
  /** Whether the instance's answer to that request is lost on its way back. */
  lost: (call: number) => boolean
}

/** Filled before each test by `startLinkScene`. */
export const scene = { roots: [], members: [], asked: [], sent: [], reach: () => true, lost: () => false } as Partial<LinkScene> as LinkScene

/** A folder of the test's own, which goes with the scene. */
export function sceneFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'aleph-link-'))
  scene.roots.push(folder)
  return folder
}

/** What Ana's computers ask the instance with. A request it can't be reached for fails as one out of reach does. */
export const send: typeof fetch = async (url, init) => {
  const { pathname } = new URL(url instanceof Request ? url.url : String(url))
  if (pathname.includes('/links/')) {
    if (!scene.reach(scene.asked.length + 1)) throw new TypeError('the instance is out of reach')
    const { answer: written } = typeof init?.body === 'string' ? (JSON.parse(init.body) as { answer: LinkAnswer }) : {}
    scene.asked.push(written?.opens ?? 'read')
    if (written !== undefined) scene.sent.push(written.sig)
    const call = scene.asked.length
    const answer = await fetch(url, init)
    if (scene.lost(call)) throw new TypeError('the answer was lost')
    return answer
  }
  return fetch(url, init)
}
/** What the tests ask it with, which always reaches it. */
export const client = () => clientFor(scene.server.domain, fetch)

/** Ana's name claimed on the instance. */
export async function claimAna(): Promise<void> {
  const body = signHandleClaim({ name: 'ana', domain: scene.server.domain, author: ana.key, claimedAt: AT }, anaDesktop.seed, anaDesktop.proof)
  expect(await client().claimHandle({ params: { name: 'ana' }, body })).toMatchObject({ ok: true })
}

/** Starts the instance and a relay for the tests of a file, with Ana's name claimed, and ends them. */
export function startLinkScene(): void {
  beforeAll(async () => {
    scene.server = await startScratchInstance({ registration: 'open' })
  })
  afterAll(() => scene.server.stop())

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AT)
    scene.asked = []
    scene.sent = []
    scene.reach = () => true
    scene.lost = () => false
    scene.relay = await startTestRelay()
    await scene.server.restart({ registration: 'open', wipe: true })
    await claimAna()
  })

  afterEach(async () => {
    for (const one of scene.members.splice(0)) await one.close()
    await scene.relay.close()
    removeRoots(scene.roots)
    vi.useRealTimers()
  })
}

function computer(options: Partial<MemberOptions> & Pick<MemberOptions, 'actor'>): Member {
  const made = member({
    relay: scene.relay.address,
    text: EMPTY_WORKSPACE,
    clock: () => Date.now(),
    roots: scene.roots,
    instance: { fetch: send, home: scene.server.domain },
    ...options,
  })
  scene.members.push(made)
  return made
}

export const desktopOf = (options: Partial<MemberOptions> = {}): Member =>
  computer({ actor: testActor(ana, anaDesktop, 'Ana Lima', { devices: () => [anaLaptop.key] }), ...options })

/** Cai's laptop, with nothing shared and no handle, as someone who was sent a link has it. */
export const caiOf = (options: Partial<MemberOptions> = {}): Member => computer({ actor: testActor(cai, caiLaptop, 'Cai Reis'), ...options })

/** Ana's trip plan, shared from their desktop. */
export async function shared(options: Partial<MemberOptions> = {}): Promise<Member> {
  const a = desktopOf({ text: TRIP_WORKSPACE, ...options })
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  await until('the log is whole', () => live(a).caughtUp && live(a).state.pending.length === 0 && live(a).state.seeded)
  return a
}

/** Ana's laptop, over a copy of the folder the desktop wrote, once it holds the node's key. */
export async function laptopOf(first: Member, options: Partial<MemberOptions> = {}): Promise<Member> {
  const l = computer({ actor: testActor(ana, anaLaptop, 'Ana Lima'), workspace: copiedWorkspace(first, scene.roots), writes: () => false, ...options })
  await l.service.settle()
  await until('the laptop holds the node’s key', () => (l.service.peek(TRIP)?.keys.node ?? null) !== null && live(l).caughtUp)
  return l
}

/** The same computer started again over its workspace. */
export async function again(one: Member, options: Partial<MemberOptions> = {}): Promise<Member> {
  const workspace = { root: one.root, folder: one.folder, indexDir: one.indexDir, db: one.db, ctx: one.ctx }
  await one.service.stop()
  scene.members.splice(scene.members.indexOf(one), 1)
  const next = computer({ actor: one.actor, text: '', workspace, ...options })
  await next.service.settle()
  return next
}

export const seedOf = (node: LiveNode): Uint8Array => {
  if (node.keys.node === null) throw new Error('this computer holds no key of the node')
  return node.keys.node
}
export const linkEdit = (node: LiveNode, number: number): AudienceInput => ({ audience: 'link-edit', link: nodeLinkOf(seedOf(node), number) })

/** Ana says who can open the node, keeping the people `keeps` names of those who came by the link. */
export function decide(node: LiveNode, opens: AudienceInput, keeps: PublicKeyHex[] = []): void {
  say(node, makeNodeAudience(seedOf(node), { opens, keeps, ...nextTurn(node.said()), ...signedNext(node) }))
}

/** The content key someone with the node's link number `number` gets from the instance, or why they get none. */
export async function opened(node: LiveNode, number: number): Promise<Uint8Array | string> {
  const found = await client().readLink({ params: { person: ana.key, node: TRIP } })
  if (!found.ok) return found.code
  const { open, answer } = found.value
  const part = parseLinkPart(linkPartOf(seedOf(node), number))
  if (part === null || !isRoomOf(part, open.issuer)) return 'another room'
  if (answer.opens !== 'live') return answer.opens
  return openLinkBox(linkKeysOf(part.secret, open.issuer).live, answer.box) ?? 'no key'
}
export const keyNow = (node: LiveNode): Uint8Array | undefined => node.keys.epochs.get(node.roster()?.epoch ?? -1)
export const opensNow = async (node: LiveNode, number: number): Promise<boolean> => {
  const [key, now] = [await opened(node, number), keyNow(node)]
  return typeof key !== 'string' && now !== undefined && Buffer.from(key).equals(Buffer.from(now))
}
/** The answers in the room's log, by what each opens. */
export const answers = (node: LiveNode): string[] =>
  node.state.controls.flatMap(({ control }) => ('purpose' in control && control.purpose === 'link-answer' ? [control.opens] : []))

/** Cai joins by link number `number`, under the turn that holds. */
export async function caiJoins(node: LiveNode, number: number): Promise<void> {
  const line = await connect(scene.relay, caiLaptop)
  const { room } = node
  const seed = linkKeysOf(linkSecretOf(seedOf(node), number), room).seed
  const join = makeLinkJoin({ room, turn: node.roster()?.audience?.turn ?? 0, at: AT }, seed, caiLaptop.seed, caiLaptop.proof)
  expect(await line.ask({ type: 'put-control', id: nextId(), room, control: join })).toMatchObject({ type: 'ack' })
  line.close()
}
/** Whether the log holds the key of epoch 0 wrapped for `device`. */
export const wrapped = (node: LiveNode, device: PublicKeyHex): boolean => node.log.some(({ control }) => 'wrap' in control && control.wrap.to === device)
export const isIn = (node: LiveNode, person: PublicKeyHex): boolean => node.roster()?.members.some((one) => one.person === person) === true

// What a computer a person approved after a node was shared with them, or by
// them, does by itself (docs/plans/network-1-people.md, section 10): every
// computer a person approves holds their key, so it reads, accepts and shares
// with no other computer on, the sharer's or their own. Over a real relay and
// an instance in the test's process (`test-instance.ts`). Ana shares
// "Trip plan" with Bea, and Cai is a third person. Every person is invented.

import { cpSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, anaLaptop, bea, beaDesktop, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { acceptOn, ctxOf, requestOn, startComputer, type Computer, type Computers } from '../../../test-support/shared-computers.js'
import type { Actor } from '../identity/actor.js'
import { writeFolderText } from '../org-sync/test-support.js'
import { acceptRequest, readInbox, requestAt, testInstance, type TestInstance } from './test-instance.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  TRIP,
  TRIP_WORKSPACE,
  copiedWorkspace,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
  type TestWorkspace,
} from './test-support.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let instance: TestInstance
/** Bea's computers that run a session over their folder, and what stops their listeners. */
const computers: Computer[] = []
const listeners: Array<() => void> = []

beforeEach(async () => {
  relay = await startTestRelay()
  instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
    { handle: 'cai', person: cai, device: caiLaptop, name: 'Cai Reis' },
  ])
})

afterEach(async () => {
  for (const stop of listeners.splice(0)) stop()
  for (const one of computers.splice(0)) await shut(one)
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
})

/** Closes a computer that runs a session: its service first, then its session. */
async function shut(one: Computer): Promise<void> {
  await one.service.stop()
  one.session.close()
}

function start(actor: Actor, text: string, workspace?: TestWorkspace): Member {
  const over = workspace === undefined ? {} : { workspace, writes: () => false }
  const made = member({ actor, relay: relay.address, text, clock: Date.now, roots, instance, ...over })
  members.push(made)
  void made.service.settle()
  return made
}

const startAna = (): Member => start(testActor(ana, anaDesktop, 'Ana Lima'), TRIP_WORKSPACE)

/** Closes `one`: nothing of it answers from then on. */
async function stop(one: Member): Promise<void> {
  members = members.filter((other) => other !== one)
  await one.close()
}

/** `sharer` shares the trip plan with the person who goes by `handle`. */
async function share(sharer: Member, handle: string): Promise<void> {
  const found = await sharer.service.network({ do: 'find', typed: handle })
  if (!found.ok || found.person === undefined) throw new Error(`${handle} was not found`)
  expect(await sharer.service.network({ do: 'share', node: TRIP, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node: TRIP })
}

/** The trip plan shared with Bea, its rows on the relay and the invitation in her inbox: nothing more of Ana's computer is needed. */
async function sharedWithBea(): Promise<Member> {
  const a = startAna()
  await share(a, '@bea')
  await until('the relay holds the node’s rows', () => a.service.peek(TRIP)?.state.seeded === true)
  await until('the invitation is left', () => instance.inbox(bea.key).length === 1)
  return a
}

/** What the computer's folder holds of the room of the trip plan, which another computer of the person reads. */
const manifestOf = (one: Member): string => join(one.folder, '.aleph', 'shared', `${TRIP}.json`)

describe('a computer a person approved after a node was shared', () => {
  it('shows the request with the sharer’s computer off, though the instance never listed it and no wrap was made for it, and Accept brings the node', async () => {
    const a = await sharedWithBea()
    await stop(a)
    const desktop = start(testActor(bea, beaDesktop, 'Bea Sousa'), EMPTY_WORKSPACE)
    const request = await requestAt(desktop)
    expect(request).toMatchObject({ node: TRIP, title: 'Trip plan', from: { name: 'Ana Lima' } })
    expect(instance.inbox(bea.key)[0]?.invitation.wraps.map((wrap) => wrap.to)).not.toContain(beaDesktop.key)
    expect(desktop.text(TRIP)).toBeUndefined()
    expect(await acceptRequest(desktop, request)).toEqual({ ok: true, node: TRIP })
    expect(desktop.text(FERRY)).toBe('Book the ferry')
    expect(desktop.notes).toEqual([])
  }, 60_000)

  // A node she accepted and placed nowhere is in no file, and has no manifest: its room reaches her other computer in the
  // workspace's document, which only a session writes and reads (`test-support/shared-computers.ts`).
  it('opens a node the person accepted on another computer, which is off, from the workspace’s folder', async () => {
    const a = await sharedWithBea()
    const root = mkdtempSync(join(tmpdir(), 'aleph-later-computer-'))
    roots.push(root)
    const all: Computers = { root, relay: relay.address, person: bea, name: 'Bea Sousa', made: computers, listeners, instance: instance.fetch }
    const [first, second] = [join(root, 'copy-laptop'), join(root, 'copy-desktop')]
    mkdirSync(first)
    writeFolderText(first, EMPTY_WORKSPACE)

    const laptop = await startComputer(all, 'laptop', first, beaLaptop)
    expect(await acceptOn(laptop, await requestOn(laptop))).toEqual({ ok: true, node: TRIP })
    await until('the laptop deleted the invitation', () => instance.inbox(bea.key).length === 0)
    computers.splice(computers.indexOf(laptop), 1)
    laptop.session.flush()
    await shut(laptop)
    cpSync(first, second, { recursive: true })
    // Typed once the laptop is off, so the desktop can read it only from the room, with the room's key.
    a.window(TRIP).type(FERRY, 0, 'Today: ')
    await until('Ana’s index holds her words', () => a.text(FERRY) === 'Today: Book the ferry')
    await a.service.idle()
    await until('the relay took them', async () => (await a.service.nodes())[0]?.unsent === 0)
    await stop(a)

    const desktop = await startComputer(all, 'desktop', second, beaDesktop)
    const ferry = (): unknown => ctxOf(desktop).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(FERRY)
    await until('the desktop holds the node as it stands', () => ferry() === 'Today: Book the ferry', 20_000)
    expect(desktop.service.peek(TRIP)?.state.stage).toBe('open')
    expect((await desktop.service.state()).requests).toEqual([])
    expect(await desktop.service.joins()).toEqual([])
    expect(desktop.notes).toEqual([])
  }, 60_000)

  it('of the sharer, started alone, holds the node’s key, shares the node with another person and removes them', async () => {
    const a = startAna()
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the node’s rows', () => a.service.peek(TRIP)?.state.seeded === true)
    await until('the manifest is written', () => existsSync(manifestOf(a)))
    const room = a.service.peek(TRIP)?.state.room ?? ''
    // The desktop knows of no other computer: the node's key is wrapped for Ana's person key alone.
    await until('the relay holds that wrap', () => relay.store.ownerWraps(room).length === 1)
    const folder = copiedWorkspace(a, roots)
    await stop(a)
    const laptop = start(testActor(ana, anaLaptop, 'Ana Lima'), '', folder)
    await until('the laptop holds the node’s key', () => (laptop.service.peek(TRIP)?.keys.node ?? null) !== null)
    await until('the laptop can write', () => laptop.service.peek(TRIP)?.writing() !== null)

    await share(laptop, '@cai')
    const c = start(testActor(cai, caiLaptop, 'Cai Reis'), EMPTY_WORKSPACE)
    expect(await acceptRequest(c, await requestAt(c))).toEqual({ ok: true, node: TRIP })
    expect(c.text(FERRY)).toBe('Book the ferry')
    expect(await laptop.service.network({ do: 'remove', node: TRIP, person: cai.key })).toMatchObject({ ok: true })
    await until('Cai’s computer let the node go', () => c.service.peek(TRIP) === null)
    await until('the laptop holds Ana alone', async () => (await laptop.service.nodes())[0]?.members.length === 1)
    expect(laptop.notes).toEqual([])
  }, 60_000)

  it('shows nothing on one approved by an older build, notes it once, and shows the request once it holds the key', async () => {
    const a = await sharedWithBea()
    await stop(a)
    // The test's computer reads this at each use of a key, as the identity's actor reads what the computer holds.
    const holding = { holdsPersonKey: false }
    const desktop = start(testActor(bea, beaDesktop, 'Bea Sousa', holding), EMPTY_WORKSPACE)
    expect(await readInbox(desktop)).toEqual([])
    expect(await readInbox(desktop)).toEqual([])
    expect(desktop.notes).toEqual(['[sharing] inbox: no-wrap'])
    // Its person types the recovery sheet there ("Keep my key here too"), which changes nothing the service compares.
    holding.holdsPersonKey = true
    expect(await requestAt(desktop)).toMatchObject({ node: TRIP, title: 'Trip plan' })
    expect(desktop.notes).toEqual(['[sharing] inbox: no-wrap'])
  }, 60_000)
})

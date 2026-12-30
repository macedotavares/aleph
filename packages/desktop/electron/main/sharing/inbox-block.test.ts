// What a block does with the blocked person's invitations (docs/formats/instance-api.md,
// What Aleph does with an inbox), over a real relay and an instance in the
// test's process (`test-instance.ts`): each is held back and deleted, so it
// takes no place in the inbox, and it is a request again after an unblock, on
// each of the person's computers and after a restart. Every person is invented.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NetworkRequest } from '@aleph/shared'
import {
  ana,
  anaDesktop,
  bea,
  beaDesktop,
  beaLaptop,
  cai,
  caiLaptop,
  dan,
  danLaptop,
  type Device,
  type Key,
} from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { acceptRequest, readInbox, requestAt, testInstance, type InboxLimits, type TestInstance } from './test-instance.js'
import { EMPTY_WORKSPACE, FERRY, NOTES, TRIP, TRIP_WORKSPACE, member, quickWait, removeRoots, testActor, until, type Member } from './test-support.js'
import type { Wait } from './relay-client.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let instance: TestInstance

/** The instance of a test, which takes any number of invitations unless given `limits`. */
function instanceWith(limits?: InboxLimits): TestInstance {
  return testInstance(
    [
      { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
      { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
      { handle: 'cai', person: cai, device: caiLaptop, name: 'Cai Reis' },
      { handle: 'dan', person: dan, device: danLaptop, name: 'Dan Melo' },
    ],
    limits,
  )
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
  instance = instanceWith()
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

/** Someone who shares the trip plan's blocks from a computer of their own. */
function startSender(person: Key, device: Device, name: string): Member {
  const made = member({ actor: testActor(person, device, name), relay: relay.address, text: TRIP_WORKSPACE, clock: () => Date.now(), roots, instance })
  members.push(made)
  void made.service.settle()
  return made
}

const startAna = (): Member => startSender(ana, anaDesktop, 'Ana Lima')

/** The read that comes every five minutes is left out of these tests, so an inbox is read when a test asks, and by the computer it asks. */
const noPace: Wait = (ms, then) => (ms >= 60_000 ? () => undefined : quickWait(ms, then))

/** A computer of Bea's: her laptop, a desktop that holds its own key alone, or one of them started again with its workspace and its app data as it left them. */
function startBea(which: 'laptop' | 'desktop' = 'laptop', before?: Member): Member {
  const fresh = which === 'laptop' ? testActor(bea, beaLaptop, 'Bea Sousa') : testActor(bea, beaDesktop, 'Bea Sousa', { holdsPersonKey: false })
  const made = member({
    actor: before?.actor ?? fresh,
    relay: relay.address,
    text: EMPTY_WORKSPACE,
    clock: () => Date.now(),
    roots,
    instance,
    wait: noPace,
    ...(before === undefined ? {} : { workspace: before }),
  })
  if (before !== undefined) members.splice(members.indexOf(before), 1)
  members.push(made)
  void made.service.settle()
  return made
}

/** `sender` shares `node` with Bea by her handle. */
async function shareWithBea(sender: Member, node = TRIP): Promise<void> {
  const found = await sender.service.network({ do: 'find', typed: '@bea' })
  if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
  expect(await sender.service.network({ do: 'share', node, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node })
}

const requestsOf = async (one: Member): Promise<NetworkRequest[]> => (await one.service.state()).requests
const nodesAt = async (one: Member): Promise<string[]> => (await readInbox(one)).map(({ node }) => node).sort()
const inboxOfBea = (): number => instance.inbox(bea.key).length
const block = (b: Member, { room, from }: NetworkRequest) => b.service.network({ do: 'block', room, from: from.person })

/** Bea blocks whoever sent the one request that waits, and her Aleph deletes what they sent. */
async function blockSender(b: Member, deleted: number): Promise<void> {
  expect(await block(b, await requestAt(b))).toEqual({ ok: true })
  await until('the blocked person’s invitation left the inbox', async () => (await readInbox(b)).length === 0 && instance.deleted(bea.key) === deleted)
}

/** `one` reads Bea's inbox until the instance holds `deleted` addresses she deleted: an invitation from someone blocked was held back there. */
async function heldBackAt(one: Member, deleted: number): Promise<void> {
  await until('the invitation was held back and deleted', async () => (await readInbox(one)).length === 0 && instance.deleted(bea.key) === deleted)
}

const heldDir = (one: Member): string => join(one.folder, '.aleph', 'inbox-held')
/** The kinds of the files `one`'s folder holds for what was held back, in order. */
const heldFiles = (one: Member): string[] =>
  (existsSync(heldDir(one)) ? readdirSync(heldDir(one)) : []).map((name) => /-(held|answered)\.json$/u.exec(name)?.[1] ?? name).sort()

/** The folder's sync, from one computer of Bea's to another: who is blocked, and the files of what was held back, as `from` has them. */
function carry(from: Member, to: Member): void {
  mkdirSync(join(to.folder, '.aleph'), { recursive: true })
  for (const name of ['people.json', 'inbox-held']) {
    rmSync(join(to.folder, '.aleph', name), { recursive: true, force: true })
    if (existsSync(join(from.folder, '.aleph', name))) cpSync(join(from.folder, '.aleph', name), join(to.folder, '.aleph', name), { recursive: true })
  }
}

/** A moment passes, so what the person does next is noted later than what they did before. */
const later = (): void => {
  vi.setSystemTime(Date.now() + 1000)
}

describe('a block', () => {
  it('deletes the blocked person’s invitations, at the block and at each read after it, and their sender’s count stands', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await requestAt(b)
    expect([inboxOfBea(), instance.places(ana.key)]).toEqual([1, 1])
    await blockSender(b, 1)
    // The instance answers Ana for the address as before, so she can't tell the block from silence.
    expect([inboxOfBea(), instance.places(ana.key)]).toEqual([0, 1])
    expect((await b.service.state()).people).toMatchObject([{ person: ana.key, blocked: true }])
    await shareWithBea(a, NOTES)
    await heldBackAt(b, 2)
    expect([inboxOfBea(), instance.places(ana.key)]).toEqual([0, 2])
    // What was held back is in the folder as the instance held it: sealed, with no title to read.
    expect(heldFiles(b)).toEqual(['held', 'held'])
    const kept = readdirSync(heldDir(b)).map((name) => readFileSync(join(heldDir(b), name), 'utf8'))
    expect(kept.some((text) => text.includes('Trip plan') || text.includes('Ana Lima'))).toBe(false)
    expect([a.notes, b.notes]).toEqual([[], []])
  }, 60_000)

  it('of two senders leaves the inbox free for a third, where their invitations filled it before', async () => {
    instance = instanceWith({ inbox: 2, sender: 5 })
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await blockSender(b, 1)
    const c = startSender(cai, caiLaptop, 'Cai Reis')
    await shareWithBea(c)
    await blockSender(b, 2)
    const d = startSender(dan, danLaptop, 'Dan Melo')
    await shareWithBea(d)
    expect(await requestAt(b)).toMatchObject({ node: TRIP, from: { person: dan.key } })
    expect([inboxOfBea(), instance.places(ana.key), instance.places(cai.key)]).toEqual([1, 1, 1])
    expect(d.notes).toEqual([])
  }, 60_000)

  it('ended shows what was shared before it and during it, each to accept, decline or block like any other', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await blockSender(b, 1)
    await shareWithBea(a, NOTES)
    await heldBackAt(b, 2)
    expect(await b.service.network({ do: 'unblock', person: ana.key })).toEqual({ ok: true })
    await until('both show', async () => (await nodesAt(b)).length === 2)
    expect((await requestsOf(b)).map(({ title, from }) => [title, from.name, from.known])).toEqual([
      ['Trip plan', 'Ana Lima', false],
      ['Notes', 'Ana Lima', false],
    ])
    // Blocked again, they hide again, and nothing more is deleted.
    const [trip] = await requestsOf(b)
    if (trip === undefined) throw new Error('no request')
    expect(await block(b, trip)).toEqual({ ok: true })
    expect(await readInbox(b)).toEqual([])
    expect(await b.service.network({ do: 'unblock', person: ana.key })).toEqual({ ok: true })
    await until('both show again', async () => (await nodesAt(b)).length === 2)
    // Accepting follows the room from what was held back, and once the node is open nothing is held of it.
    expect(await acceptRequest(b, trip)).toEqual({ ok: true, node: TRIP })
    expect(b.text(FERRY)).toBe('Book the ferry')
    await until('the trip plan is no request', async () => (await nodesAt(b)).join() === NOTES)
    expect(heldFiles(b)).toEqual(['answered', 'held'])
    const [notes] = await requestsOf(b)
    if (notes === undefined) throw new Error('no request')
    expect(await b.service.network({ do: 'decline', room: notes.room, from: ana.key })).toEqual({ ok: true })
    expect(await readInbox(b)).toEqual([])
    expect(heldFiles(b)).toEqual(['answered', 'answered'])
    expect(inboxOfBea()).toBe(0)
    expect(b.notes).toEqual([])
  }, 60_000)

  it('holds on the person’s other computer, which holds back what it reads, and its end shows the same on both', async () => {
    // The desktop read the inbox before, so the instance lists it and Ana's Aleph wraps each invitation's key for it.
    const desktop = startBea('desktop')
    await desktop.service.inbox()
    const [a, laptop] = [startAna(), startBea()]
    await shareWithBea(a)
    later()
    await blockSender(laptop, 1)
    carry(laptop, desktop)
    // The desktop learns of the block from the folder, and holds back what Ana shares next.
    await shareWithBea(a, NOTES)
    await heldBackAt(desktop, 2)
    expect((await desktop.service.state()).people).toMatchObject([{ person: ana.key, blocked: true }])
    expect([heldFiles(laptop), heldFiles(desktop)]).toEqual([['held'], ['held', 'held']])
    // A sync that brings the laptop's files over the desktop's loses nothing: the desktop writes again what it holds.
    carry(laptop, desktop)
    expect(heldFiles(desktop)).toEqual(['held'])
    expect(await readInbox(desktop)).toEqual([])
    expect(heldFiles(desktop)).toEqual(['held', 'held'])
    carry(desktop, laptop)
    later()
    expect(await laptop.service.network({ do: 'unblock', person: ana.key })).toEqual({ ok: true })
    await until('the laptop shows both', async () => (await nodesAt(laptop)).length === 2)
    carry(laptop, desktop)
    await until('the desktop shows both', async () => (await nodesAt(desktop)).length === 2)
    // A no on one holds on the other.
    const trip = (await requestsOf(desktop)).find(({ node }) => node === TRIP)
    if (trip === undefined) throw new Error('no request')
    expect(await desktop.service.network({ do: 'decline', room: trip.room, from: ana.key })).toEqual({ ok: true })
    expect(await nodesAt(desktop)).toEqual([NOTES])
    carry(desktop, laptop)
    expect(await nodesAt(laptop)).toEqual([NOTES])
    expect([heldFiles(laptop), inboxOfBea()]).toEqual([['answered', 'held'], 0])
    expect([desktop.notes, laptop.notes]).toEqual([[], []])
  }, 60_000)

  it('keeps what it held back through a restart, while it stands and after its end with no answer given yet', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await blockSender(b, 1)
    await b.service.stop()
    const again = startBea('laptop', b)
    expect(await readInbox(again)).toEqual([])
    expect(await again.service.network({ do: 'unblock', person: ana.key })).toEqual({ ok: true })
    await until('the trip plan shows', async () => (await nodesAt(again)).length === 1)
    await again.service.stop()
    const third = startBea('laptop', again)
    const request = await requestAt(third)
    expect(request).toMatchObject({ node: TRIP, title: 'Trip plan', from: { person: ana.key, blocked: false } })
    expect(await acceptRequest(third, request)).toEqual({ ok: true, node: TRIP })
    expect(third.text(FERRY)).toBe('Book the ferry')
  }, 60_000)
})

// The inboxes a share by handle travels through (docs/plans/network-1-people.md,
// step 1a.3), over a real relay and instances in the test's process
// (`test-instance.ts`): an invitation left on another instance, one that waits
// for an instance that was away, a person's two computers, and what takes an
// invitation back. Every person and every domain is invented.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_BLOCK_ID, present, type NetworkRequest } from '@aleph/shared'
import { ana, anaDesktop, bea, beaDesktop, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { setSharedRoom, sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { againstHeld } from './inbox-reader.js'
import { keptCopyOf } from './test-endings.js'
import { acceptRequest, readInbox, requestAt, testInstance, type TestInstance } from './test-instance.js'
import {
  EMPTY_WORKSPACE,
  FERRY,
  NOTES,
  TEST_INSTANCE,
  TRIP,
  TRIP_WORKSPACE,
  carryFolder,
  member,
  removeRoots,
  testActor,
  until,
  type Member,
} from './test-support.js'

const ELSEWHERE = 'pub.example'
const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let instance: TestInstance

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
  instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa', domain: ELSEWHERE },
    { handle: 'cai', person: cai, device: caiLaptop, name: 'Cai Reis' },
  ])
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

/** Ana's computer, on the test's first instance. */
function startAna(): Member {
  const made = member({ actor: testActor(ana, anaDesktop, 'Ana Lima'), relay: relay.address, text: TRIP_WORKSPACE, clock: () => Date.now(), roots, instance })
  members.push(made)
  void made.service.settle()
  return made
}

/** A computer of Bea's, on the other instance: her laptop, or a desktop approved with a code word, which holds its own key alone. `devices` are her others, as it knows them when asked. */
function startBea(which: 'laptop' | 'desktop' = 'laptop', devices: () => readonly string[] = () => []): Member {
  const actor =
    which === 'laptop' ? testActor(bea, beaLaptop, 'Bea Sousa', { devices }) : testActor(bea, beaDesktop, 'Bea Sousa', { devices, holdsPersonKey: false })
  const made = member({
    actor,
    relay: relay.address,
    text: EMPTY_WORKSPACE,
    clock: () => Date.now(),
    roots,
    instance: { fetch: instance.fetch, home: ELSEWHERE },
  })
  members.push(made)
  void made.service.settle()
  return made
}

/** Cai's computer, on the test's first instance, whose workspace holds the trip plan's blocks as Ana's does. */
function startCai(): Member {
  const made = member({ actor: testActor(cai, caiLaptop, 'Cai Reis'), relay: relay.address, text: TRIP_WORKSPACE, clock: () => Date.now(), roots, instance })
  members.push(made)
  void made.service.settle()
  return made
}

/** Ana shares `node` with Bea by the handle she goes by on the other instance. */
async function shareWithBea(a: Member, node = TRIP): Promise<void> {
  const found = await a.service.network({ do: 'find', typed: `@bea@${ELSEWHERE}` })
  if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
  expect(await a.service.network({ do: 'share', node, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node })
}

/** The room of Ana's trip plan, as a person's other computer's log would name it in Bea's index. */
function roomOfTrip(a: Member): SharedRoom {
  const { room, state } = present(a.service.peek(TRIP))
  return { room, relay: relay.address, openedAt: state.opened_at, owner: ana.key, theirs: true, stay: 1 }
}

const requestsOf = async (one: Member): Promise<NetworkRequest[]> => (await one.service.state()).requests

const [readAt, accept] = [readInbox, acceptRequest]
const inboxOfBea = (): number => instance.inbox(bea.key).length

describe('an invitation in an inbox', () => {
  it('reaches someone on another instance, who reads who it is from at that person’s own', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    const request = await requestAt(b)
    expect(request).toMatchObject({ node: TRIP, title: 'Trip plan', role: 'edit' })
    // The handle Ana states is shown once her instance says it is hers.
    await until('Bea reads who it is from', async () => (await requestsOf(b))[0]?.from.handle === 'ana')
    expect((await requestsOf(b))[0]?.from).toMatchObject({ person: ana.key, name: 'Ana Lima', handle: 'ana', domain: TEST_INSTANCE })
    expect(await accept(b, request)).toEqual({ ok: true, node: TRIP })
    expect(b.text(FERRY)).toBe('Book the ferry')
    // Ana keeps Bea with the instance her inbox is on.
    expect((await a.service.state()).people).toMatchObject([{ handle: 'bea', domain: ELSEWHERE, known: true }])
    expect([a.notes, b.notes]).toEqual([[], []])
  }, 60_000)

  it('is left once the person’s instance answers again, and read once the reader’s does', async () => {
    const a = startAna()
    const found = await a.service.network({ do: 'find', typed: `@bea@${ELSEWHERE}` })
    if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
    instance.away = true
    // The share stands with the instance away: the grant is the relay's, and the invitation is owed.
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    const b = startBea()
    await until('Ana’s Aleph tried the instance', () => instance.count(`/authors/${ana.key}`) > 0)
    await until('Bea’s Aleph tried the instance', () => instance.count('/inbox/read') > 0)
    expect(inboxOfBea()).toBe(0)
    expect(a.service.peek(TRIP)?.state.inbox).toEqual([{ person: bea.key, domain: ELSEWHERE }])
    instance.away = false
    // Nothing asks either Aleph to try again: each does at its own pace.
    await until('the invitation is left', () => inboxOfBea() === 1)
    await until('Bea reads it', async () => (await requestsOf(b)).length === 1)
    expect(a.service.peek(TRIP)?.state.inbox).toMatchObject([{ person: bea.key, left: '2026-12-26T10:00:00Z' }])
    expect([a.notes, b.notes]).toEqual([[], []])
  }, 60_000)

  it('answers Network’s look with the person’s own instance while it can’t be reached, and with nothing once it can', async () => {
    const b = startBea()
    expect(await b.service.network({ do: 'look' })).toEqual({ ok: true })
    instance.away = true
    expect(await b.service.network({ do: 'look' })).toEqual({ ok: true, inboxAway: { domain: ELSEWHERE, newer: false } })
    instance.away = false
    expect(await b.service.network({ do: 'look' })).toEqual({ ok: true })
    expect(b.notes).toEqual([])
  }, 60_000)

  it('answers Network’s look with the person’s own instance while it speaks a later protocol, and keeps what it read before', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await requestAt(b)
    instance.protocol = 2
    expect(await b.service.network({ do: 'look' })).toEqual({ ok: true, inboxAway: { domain: ELSEWHERE, newer: true } })
    expect((await b.service.state()).requests).toHaveLength(1)
    instance.protocol = 1
    expect(await b.service.network({ do: 'look' })).toEqual({ ok: true })
    expect((await b.service.state()).requests).toHaveLength(1)
    expect(b.notes).toEqual([])
  }, 60_000)

  it('opens on a second computer that holds its own key alone, and a no on one holds on the other', async () => {
    // The desktop read the inbox before, so the instance lists it and Ana's Aleph wraps the invitation's key for it.
    const desktop = startBea('desktop')
    await desktop.service.inbox()
    const [a, laptop] = [startAna(), startBea()]
    await shareWithBea(a)
    expect(await requestAt(desktop)).toMatchObject({ node: TRIP, title: 'Trip plan', from: { name: 'Ana Lima' } })
    const request = await requestAt(laptop)
    expect(
      instance
        .inbox(bea.key)[0]
        ?.invitation.wraps.map((wrap) => wrap.to)
        .sort(),
    ).toEqual([bea.key, beaLaptop.key, beaDesktop.key].sort())
    expect(await laptop.service.network({ do: 'decline', room: request.room, from: ana.key })).toEqual({ ok: true })
    await until('the laptop’s delete reached the instance', async () => (await readAt(laptop)).length === 0 && inboxOfBea() === 0)
    expect(await readAt(desktop)).toEqual([])
    expect([desktop.notes, laptop.notes]).toEqual([[], []])
  }, 60_000)

  it('shows on a computer approved after it was made, once another of the person’s passed its key', async () => {
    const approved: string[] = []
    const [a, laptop] = [startAna(), startBea('laptop', () => approved)]
    await shareWithBea(a)
    await requestAt(laptop)
    const desktop = startBea('desktop', () => [beaLaptop.key])
    expect(await readAt(desktop)).toEqual([])
    // Its first read may still be on its way when the window is answered.
    await until('the desktop read the inbox', () => desktop.notes.length > 0)
    expect(await readAt(desktop)).toEqual([])
    expect(desktop.notes).toEqual(['[sharing] inbox: no-wrap'])
    // The laptop sees the approval, and passes the key with no read of its own.
    approved.push(beaDesktop.key)
    await laptop.service.settle()
    await until('the laptop passed the key', () => existsSync(join(laptop.folder, '.aleph', 'inbox-notes', `${beaLaptop.key}.json`)))
    carryFolder(laptop, desktop)
    // No window asks and no read is due: the desktop looks at the folder on its own while the invitation waits.
    await until('the desktop shows it', async () => (await requestsOf(desktop)).length === 1, 3000)
    expect((await requestsOf(desktop))[0]).toMatchObject({ node: TRIP, title: 'Trip plan', from: { person: ana.key, name: 'Ana Lima' } })
    expect([desktop.notes, laptop.notes]).toEqual([['[sharing] inbox: no-wrap'], []])
  }, 60_000)

  it('is taken back when its person is taken out of the node, and when the node is no longer shared', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await requestAt(b)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Ana’s Aleph took the invitation back', async () => {
      await a.service.inbox()
      return inboxOfBea() === 0
    })
    expect(instance.deleted(bea.key)).toBe(0)
    expect(await readAt(b)).toEqual([])
    expect(a.service.peek(TRIP)?.state.inbox).toEqual([])

    await shareWithBea(a, NOTES)
    expect((await requestAt(b)).node).toBe(NOTES)
    expect(await a.service.network({ do: 'stop', node: NOTES })).toMatchObject({ ok: true })
    await until('Ana’s Aleph took the second back', async () => {
      await a.service.inbox()
      return inboxOfBea() === 0
    })
    expect(await readAt(b)).toEqual([])
    expect([a.notes, b.notes]).toEqual([[], []])
  }, 60_000)

  it('stays a request when its relay can’t be reached, and brings nothing to the computer until it can', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    const request = await requestAt(b)
    b.offline()
    expect(await accept(b, request)).toEqual({ ok: false, reason: 'unreachable' })
    expect(await requestsOf(b)).toHaveLength(1)
    expect(existsSync(join(b.indexDir, 'shared', TRIP))).toBe(false)
    expect(inboxOfBea()).toBe(1)
    b.online()
    expect(await accept(b, request)).toEqual({ ok: true, node: TRIP })
    expect(b.text(FERRY)).toBe('Book the ferry')
  }, 60_000)

  it('answers that the node is no longer there when its owner took the person out since, and can be declined', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    const request = await requestAt(b)
    // Ana's delete can't reach Bea's instance, so the invitation outlives the membership.
    instance.away = true
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    const state = () => a.service.peek(TRIP)?.state
    await until('the relay holds the removal', () => state()?.pending.length === 0)
    expect(await accept(b, request)).toEqual({ ok: false, reason: 'not-found' })
    expect(existsSync(join(b.indexDir, 'shared', TRIP))).toBe(false)
    expect(b.text(TRIP)).toBeUndefined()
    instance.away = false
    expect(await b.service.network({ do: 'decline', room: request.room, from: ana.key })).toEqual({ ok: true })
    expect(await requestsOf(b)).toEqual([])
  }, 60_000)

  it('is read at the relay’s word, with no window asking, while a line is open for another node', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    const reads = instance.count('/inbox/read')
    await shareWithBea(a, NOTES)
    // Nothing reads Bea's inbox here but her Aleph, told by the relay that she was named.
    // The read that comes every five minutes is 6 s away at this test's pace.
    await until('the second request shows', async () => (await requestsOf(b)).some(({ node }) => node === NOTES), 3000)
    expect(instance.count('/inbox/read')).toBeGreaterThan(reads)
  }, 60_000)

  it('waits as any share for a node the person kept a copy of, with nothing followed at the relay’s word', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    // A second node keeps a line to the relay open, so Bea's Aleph hears the relay say she was named.
    await shareWithBea(a, NOTES)
    await accept(b, await requestAt(b))
    createBlock(b.ctx, `Packing: [[id:${TRIP}][Trip plan]]`, null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID))
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Bea keeps a copy of the trip plan', () => keptCopyOf(b) !== null)
    const copy = keptCopyOf(b)
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    await until('the share waits for Bea', async () => (await requestsOf(b)).some(({ node }) => node === TRIP))
    await b.service.settle()
    expect(b.service.peek(TRIP)).toBeNull()
    expect(b.text(TRIP)).toBeUndefined()
    const [request] = await requestsOf(b)
    if (request === undefined) throw new Error('no request')
    expect(await accept(b, request)).toEqual({ ok: true, node: TRIP })
    expect(b.text(FERRY)).toBe('Book the ferry')
    expect(keptCopyOf(b)).toBeNull()
    expect(b.text(copy ?? '')).toBe('Trip plan')
  }, 60_000)

  it('asks nothing for a node accepted on another computer, whose room the index holds, and follows it', async () => {
    const [a, b] = [startAna(), startBea()]
    await shareWithBea(a)
    await requestAt(b)
    // What the person's other computer's log brings: the room of the node they accepted there.
    setSharedRoom(b.db, TRIP, roomOfTrip(a))
    // It is no request, not even before the node is here.
    expect(await readAt(b)).toEqual([])
    await until('the node is open here', () => b.text(FERRY) === 'Book the ferry' && b.service.peek(TRIP)?.state.stage === 'open')
    await until('the invitation is answered', async () => (await readAt(b)).length === 0 && inboxOfBea() === 0)
    expect(await requestsOf(b)).toEqual([])
  }, 60_000)

  it('brings nothing into a node whose room the index holds from a room someone else opened for its block, and is deleted', async () => {
    const [a, b] = [startAna(), startBea()]
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    // Bea's index names Ana's room, and no line to the relay is up, so nothing of it is here yet.
    b.offline()
    const room = roomOfTrip(a)
    setSharedRoom(b.db, TRIP, room)
    // Cai's workspace holds a heading with the trip plan's block, which she shares with Bea from a room of her own.
    const c = startCai()
    const found = await c.service.network({ do: 'find', typed: `@bea@${ELSEWHERE}` })
    if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
    expect(await c.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    await until('Cai’s invitation is in Bea’s inbox', async () => {
      await c.service.inbox()
      return inboxOfBea() === 1
    })
    await until('Bea’s Aleph deleted it', async () => (await readAt(b)).length === 0 && inboxOfBea() === 0)
    expect(b.notes).toContain('[sharing] inbox: bad-owner')
    expect(b.service.peek(TRIP)).toBeNull()
    expect(b.text(FERRY)).toBeUndefined()
    expect(sharedRoomOf(b.db, TRIP)).toEqual(room)
  }, 60_000)
})

// What an invitation is against the room the index holds its node in (`againstHeld`). The rooms are keys of the test's parties.
// Case 7 of docs/plans/accepted-stay.md (rule R6): an invitation for a node open here is answered only once the node
// holds its stay on a line that is up, judged on the whole log.
describe('an invitation for a node open on a computer that hasn’t judged its place yet', () => {
  it('stays in the inbox unshown while the line is down, and while the relay holds back `caught-up`, and shows once the node judged', async () => {
    const a = startAna()
    let holding = false
    const b = member({
      actor: testActor(bea, beaLaptop, 'Bea Sousa'),
      relay: relay.address,
      text: EMPTY_WORKSPACE,
      clock: () => Date.now(),
      roots,
      instance: { fetch: instance.fetch, home: ELSEWHERE },
      hears: (message) => (holding && (message as { type?: string }).type === 'caught-up' ? [] : [message]),
    })
    members.push(b)
    void b.service.settle()
    await shareWithBea(a)
    await accept(b, await requestAt(b))
    await until('Bea’s index holds the node', () => b.text(FERRY) === 'Book the ferry')
    const node = present(b.service.peek(TRIP))
    const stay = present(sharedRoomOf(b.db, TRIP)).stay
    b.offline()
    await until('the laptop knows its line is down', () => !node.host.client(node.state.relay).online)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    expect(await a.service.network({ do: 'share', node: TRIP, person: bea.key, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    await until('the new invitation is in Bea’s inbox', async () => {
      await a.service.inbox()
      return inboxOfBea() === 1
    })
    // The line is down: the node is open here, and neither answers the invitation nor lets it show.
    expect(await readAt(b)).toEqual([])
    expect(inboxOfBea()).toBe(1)
    // The line is up, and the relay holds back `caught-up`: the log is a part, and nothing is judged.
    holding = true
    b.online()
    const regranted = (): boolean => node.state.controls.some(({ control }) => 'purpose' in control && control.purpose === 'member-grant' && control.seq > stay)
    await until('the laptop heard the new grant', regranted)
    expect(await readAt(b)).toEqual([])
    expect(inboxOfBea()).toBe(1)
    expect(b.service.peek(TRIP)).toBe(node)
    // A line on which the relay says it: the stay the laptop held ended, and the new share is a request.
    holding = false
    b.offline()
    b.online()
    await until('the new share waits for Bea', async () => (await readAt(b)).some((request) => request.node === TRIP))
    expect(b.service.peek(TRIP)).toBeNull()
    expect(inboxOfBea()).toBe(1)
  }, 60_000)
})

describe('an invitation against the room the index holds', () => {
  const held = { room: cai.key, owner: ana.key }

  it('is followed unasked for the same room, which the person accepted on another computer', () => {
    expect(againstHeld({ ...held, ended: false }, cai.key, ana.key)).toBe('accepted')
  })

  it('waits for the person’s word for the same room of a node the index marks ended, since it was shared again after the ending (#2390)', () => {
    expect(againstHeld({ ...held, ended: true }, cai.key, ana.key)).toBeNull()
  })

  it('is a forgery from someone other than the owner, ended or not', () => {
    for (const ended of [false, true]) expect(againstHeld({ ...held, ended }, bea.key, bea.key)).toBe('forged')
  })
})

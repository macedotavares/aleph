// A node shared by a handle, taken back, and shared again (docs/plans/kept-copy.md, step 4; #2346): one that still
// waited for the other person's answer goes from their computer whole, and one they had opened arrives again as a
// first share does, a request that they accept, beside the copy they kept, which stays as it is. Over a real relay
// and an instance that answers from a list. Every person and text is invented.
//
// A computer of theirs that keeps the node marked ended through a removal and a new share in the same room makes the
// copy of the stay that ended, under the ids their other computer gave it, and the new share waits for them (#2390).

import { existsSync } from 'node:fs'
import { HOME_BLOCK_ID, present } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaDesktop, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { endStay, sharedRoomOf } from '../db/shared-rows.js'
import { HANDLERS } from '../ipc/registry.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { asSharing } from '../services/shared-guard.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { Joins } from './join.js'
import { copyIdOf } from './kept-copy-id.js'
import { markEnded } from './manifest.js'
import { nodeDir } from './node-store.js'
import { heldAs, keptCopyOf } from './test-endings.js'
import { acceptRequest, readInbox, requestAt, testInstance } from './test-instance.js'
import { EMPTY_WORKSPACE, FERRY, PACK, TRIP, TRIP_WORKSPACE, heading, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let instance: ReturnType<typeof testInstance>

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
  instance = testInstance([
    { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
    { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
  ])
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function start(name: 'ana' | 'bea', text = name === 'ana' ? TRIP_WORKSPACE : EMPTY_WORKSPACE): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots, instance })
  members.push(made)
  void made.service.settle()
  return made
}

/** Ana shares the trip plan with Bea by her handle, as the Share window does. */
async function shareWithBea(a: Member): Promise<void> {
  const found = await a.service.network({ do: 'find', typed: '@bea' })
  if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
  expect(await a.service.network({ do: 'share', node: TRIP, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node: TRIP })
}

/** The rows under `parent` in `one`'s index, in order. */
const textsUnder = (one: Member, parent: string): string[] =>
  one.db
    .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position, p.rowid')
    .pluck()
    .all(parent) as string[]

/**
 * Ana shares the trip plan, Bea accepts it, and Ana takes her out again. With `keeps`, a row of Bea's own links to
 * the node first, so she keeps a copy, whose root is the answer; without, she only opened it and keeps nothing.
 */
async function takenBack(a: Member, b: Member, keeps: boolean): Promise<string | null> {
  await shareWithBea(a)
  expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
  await until('Ana reads that Bea has it', async () => (await a.service.nodes())[0]?.members.find(({ person }) => person === bea.key)?.waiting === undefined)
  await until('Bea’s index holds the node', () => b.text(FERRY) === 'Book the ferry')
  if (keeps) createBlock(b.ctx, `Packing: [[id:${TRIP}][Trip plan]]`, null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID))
  expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
  await until('the node left Bea’s computer', () => b.service.peek(TRIP) === null && heldAs(b) === null && b.text(TRIP) === undefined)
  return keptCopyOf(b)
}

/**
 * Ana shares the trip plan with Bea, who accepts on her laptop and links to it from a row of her own, so she keeps a
 * copy when it ends. The room's row as Bea's computers hold it, and the number of the grant that began her stay.
 */
async function acceptedByBea(a: Member, b: Member): Promise<{ held: NonNullable<ReturnType<typeof sharedRoomOf>>; stay: number }> {
  await shareWithBea(a)
  expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
  await until('Bea’s index holds the node', () => b.text(FERRY) === 'Book the ferry')
  createBlock(b.ctx, `Packing: [[id:${TRIP}][Trip plan]]`, null, HOME_BLOCK_ID, positionAfterLast(b.db, HOME_BLOCK_ID))
  const stay = present(
    a.service
      .peek(TRIP)
      ?.roster()
      ?.members.find((one) => one.person === bea.key),
  ).seq
  return { held: present(sharedRoomOf(b.db, TRIP)), stay }
}

/** Ana takes Bea out, and her relay holds the removal. */
async function removeBea(a: Member): Promise<void> {
  expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
  await until(
    'the relay took the removal',
    () =>
      a.service.peek(TRIP)?.state.pending.length === 0 &&
      a.service
        .peek(TRIP)
        ?.roster()
        ?.members.every((one) => one.person !== bea.key) === true,
  )
}

/** `one` made the copy of the stay `stay` and keeps nothing of the node shared, Ana's new share waits for Bea there, and Accept opens it beside the copy. */
async function copyThenRequest(one: Member, room: string, stay: number): Promise<void> {
  const copy = copyIdOf(room, stay, TRIP)
  await until('the copy of the stay that ended is made', async () => {
    await one.service.settle()
    return keptCopyOf(one) === copy
  })
  expect(textsUnder(one, copy)).toEqual(['Book the ferry', 'Pack the maps'])
  const request = await requestAt(one)
  expect(request).toMatchObject({ node: TRIP, title: 'Trip plan', role: 'edit' })
  expect(await acceptRequest(one, request)).toEqual({ ok: true, node: TRIP })
  expect(one.service.peek(TRIP)?.state.stage).toBe('open')
  expect(one.text(FERRY)).toBe('Book the ferry')
  expect(textsUnder(one, copy)).toEqual(['Book the ferry', 'Pack the maps'])
}

/** The grants Bea's accepts in the room's log name, as the relay stores them. */
const acceptsOfBea = (room: string): number[] =>
  relay.store
    .controls(room, 0)
    .map((held) => JSON.parse(new TextDecoder().decode(held.document)) as { accept?: { person: string; grant: number } })
    .flatMap(({ accept }) => (accept?.person === bea.key ? [accept.grant] : []))

describe('a node Ana shared with Bea’s handle and took back', () => {
  it('goes from Bea’s inbox while it still waited for her answer, and nothing of it was ever on her computer', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    await requestAt(b)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Bea’s request is gone', async () => {
      await a.service.inbox()
      return (await readInbox(b)).length === 0
    })
    expect(b.service.peek(TRIP)).toBeNull()
    expect(existsSync(nodeDir(b.indexDir, TRIP))).toBe(false)
    expect(b.text(TRIP)).toBeUndefined()
    expect((await b.service.state()).ended).toEqual([])
  })

  // #2346: before the kept copy had ids of its own, this Accept met the node's ids in Bea's Trash and opened nothing.
  it('arrives as a first share after Bea sent her copy to the Trash, and Accept opens it', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const copy = present(await takenBack(a, b, true))
    HANDLERS['trash_block']?.(b.ctx, { blockId: copy })
    await shareWithBea(a)
    const request = await requestAt(b)
    expect(request).toMatchObject({ node: TRIP, title: 'Trip plan', role: 'edit' })
    expect(await acceptRequest(b, request)).toEqual({ ok: true, node: TRIP })
    expect(b.service.peek(TRIP)?.state.stage).toBe('open')
    expect(b.text(FERRY)).toBe('Book the ferry')
    expect(b.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(copy)).toBeDefined()
  }, 30_000)

  it('arrives beside the copy Bea keeps as a new node, which takes Ana’s typing while the copy stays as it is', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const copy = present(await takenBack(a, b, true))
    const kept = textsUnder(b, copy)
    expect(kept).toEqual(['Book the ferry', 'Pack the maps'])
    // Ana writes between the removal and the second share.
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Ana’s words are in her index', () => a.text(FERRY) === 'Early: Book the ferry')
    await shareWithBea(a)
    // It waits for her word: nothing of it is followed or written until she accepts.
    const request = await requestAt(b)
    expect(b.service.peek(TRIP)).toBeNull()
    expect(b.text(TRIP)).toBeUndefined()
    expect(await acceptRequest(b, request)).toEqual({ ok: true, node: TRIP })
    await until('Bea reads what Ana wrote', () => b.text(FERRY) === 'Early: Book the ferry')
    a.window(TRIP).type(PACK, 0, 'Later: ')
    await until('Bea reads what Ana writes now', () => b.text(PACK) === 'Later: Pack the maps')
    expect(textsUnder(b, copy)).toEqual(kept)
    expect(await readInbox(b)).toEqual([])
  }, 30_000)

  // #2264: with the clock standing still and nobody writing between the removal and the second share.
  it('opens on Bea’s computer when Ana shares it again at once, with nobody writing in between', async () => {
    const [a, b] = [start('ana'), start('bea')]
    expect(await takenBack(a, b, false)).toBeNull()
    await shareWithBea(a)
    expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
    expect(b.service.peek(TRIP)?.state.stage).toBe('open')
    expect(heldAs(b)).toEqual({ state: 'open', role: 'edit' })
    expect(b.text(FERRY)).toBe('Book the ferry')
    await until('Bea can write in it', () => b.service.peek(TRIP)?.writing() !== null)
    b.window(TRIP).type(FERRY, 0, 'Bea: ')
    await until('Ana reads Bea’s words', () => a.text(FERRY) === 'Bea: Book the ferry')
  }, 30_000)

  it('answers that it failed at once where a row of Bea’s own has the node’s id, and keeps the request', async () => {
    const [a, b] = [start('ana'), start('bea', EMPTY_WORKSPACE + heading(3, 'A row of my own', TRIP))]
    await shareWithBea(a)
    const request = await requestAt(b)
    // An accept that only waited for rows would be answered with no node, after the whole wait.
    expect(await acceptRequest(b, request)).toEqual({ ok: false, reason: 'failed' })
    expect(b.service.peek(TRIP)).toBeNull()
    expect(existsSync(nodeDir(b.indexDir, TRIP))).toBe(false)
    expect(b.text(TRIP)).toBe('A row of my own')
    expect(await readInbox(b)).toHaveLength(1)
    expect(await b.service.network({ do: 'decline', room: request.room, from: ana.key })).toEqual({ ok: true })
    expect(await readInbox(b)).toEqual([])
  }, 30_000)
})

describe('a node Ana shares with Bea again in its room, while a computer of Bea’s keeps it marked ended', () => {
  /** Bea's desktop: the folder's files, with the trip plan placed on her home and held as a node Ana shared in `held`, and no document of it. */
  function desktopOf(held: NonNullable<ReturnType<typeof sharedRoomOf>>, hears?: (message: unknown) => unknown[]): Member {
    const actor = testActor(bea, beaDesktop, 'Bea Sousa')
    const d = member({ actor, relay: relay.address, text: TRIP_WORKSPACE, clock: () => Date.now(), roots, instance, ...(hears === undefined ? {} : { hears }) })
    members.push(d)
    asSharing(d.db, () => moveHomeToShared(d.ctx, TRIP, held))
    return d
  }

  /** What the log of Bea's other computer brings to `one` once that computer ended her stay `held` names: the mark, and the node marked ended. */
  function ended(one: Member, held: NonNullable<ReturnType<typeof sharedRoomOf>>): void {
    one.db.transaction(() => {
      endStay(one.db, TRIP, held.room, held.stay, false)
      markEnded(one.db, TRIP)
    })()
  }

  it('with a relay that hands over no grant, makes the copy the laptop made, and the new share waits for Bea', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const { held, stay } = await acceptedByBea(a, b)
    // A relay from before step 3 of the kept copy: a computer whose follow it refuses hears the endings alone, and a member's hears the whole log.
    let following = false
    const d = desktopOf(held, (message) => {
      const { type, control } = message as { type?: string; control?: { purpose?: string } }
      if (control?.purpose === 'room-open') following = true
      if (type === 'error') following = false
      return !following && control?.purpose === 'member-grant' ? [] : [message]
    })
    await removeBea(a)
    await until('the laptop made its copy', () => keptCopyOf(b) === copyIdOf(held.room, stay, TRIP))
    // The desktop's row holds the stay the laptop held, so the endings the relay hands over are enough for the copy's ids.
    await until('the desktop made the same copy', async () => {
      await d.service.settle()
      return keptCopyOf(d) === copyIdOf(held.room, stay, TRIP)
    })
    expect(heldAs(d)).toBeNull()
    await shareWithBea(a)
    await copyThenRequest(d, held.room, stay)
  }, 30_000)

  it('learned from the laptop’s log, makes the copy of the stay that ended with no word from the relay', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const { held, stay } = await acceptedByBea(a, b)
    const d = desktopOf(held)
    await removeBea(a)
    await until('the laptop made its copy', () => keptCopyOf(b) === copyIdOf(held.room, stay, TRIP))
    // What the laptop's log brings: the mark that its stay ended, which marks the node (`../document/adopt-shared.ts`).
    // The copy's rows are left out here, so the desktop makes them itself, under the same ids, while it can't reach the relay.
    ended(d, held)
    expect(heldAs(d)).toEqual({ state: 'ended', role: 'view' })
    d.offline()
    await until('the desktop made the same copy', async () => {
      await d.service.settle()
      return keptCopyOf(d) === copyIdOf(held.room, stay, TRIP)
    })
    d.online()
    await shareWithBea(a)
    await copyThenRequest(d, held.room, stay)
  }, 30_000)

  it('live on a computer away from the relay that learns of the removal from the log, makes the copy once the relay is back', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const { held, stay } = await acceptedByBea(a, b)
    b.offline()
    await removeBea(a)
    // What the log of her other computer brings, while the laptop can't reach the relay.
    ended(b, held)
    expect(b.service.peek(TRIP)?.state.stage).toBe('open')
    await shareWithBea(a)
    b.online()
    // No settle runs until the relay's log reached the laptop: the node is let go, or it heard Ana's new grant.
    const regranted = (): boolean =>
      b.service.peek(TRIP)?.state.controls.some(({ control }) => 'purpose' in control && control.purpose === 'member-grant' && control.seq > stay) === true
    await until('the relay’s log reached the laptop', () => b.service.peek(TRIP) === null || regranted())
    await copyThenRequest(b, held.room, stay)
  }, 30_000)
})

// docs/plans/accepted-stay.md: a computer holds the stay its person said yes to, and judges its place against it.
describe('a node open on Bea’s laptop while it was away from the relay, once it is back', () => {
  // Case 1 (#2399).
  it('after Ana took her out and shared it with her again, ends the stay it held with her copy, and the new share waits for her word', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const { held, stay } = await acceptedByBea(a, b)
    await until('the relay holds her accept', () => acceptsOfBea(held.room).length === 1)
    b.offline()
    await removeBea(a)
    await shareWithBea(a)
    b.online()
    const copy = copyIdOf(held.room, stay, TRIP)
    await until('the laptop ended the stay it held', async () => {
      await b.service.settle()
      return keptCopyOf(b) === copy && b.service.peek(TRIP) === null
    })
    expect((await b.service.state()).ended).toMatchObject([{ node: TRIP, copy }])
    // Nothing was said for her in the new stay, and the invitation to it is still in her inbox.
    await b.service.settle()
    expect(acceptsOfBea(held.room)).toEqual([stay])
    expect(await readInbox(b)).toHaveLength(1)
    await copyThenRequest(b, held.room, stay)
    await until('the relay holds her accept of the new stay', () => acceptsOfBea(held.room).length === 2)
  }, 30_000)

  // #2411: her inbox answers before the relay does, so the invitation is known as the node is let go.
  it('with the new share read from her inbox before the relay is back, ends the stay it held and says no yes of its own', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const { held, stay } = await acceptedByBea(a, b)
    await until('the relay holds her accept', () => acceptsOfBea(held.room).length === 1)
    b.offline()
    await removeBea(a)
    await shareWithBea(a)
    await a.service.inbox()
    // Read, and not shown: the node it names is still open on her laptop.
    expect(await readInbox(b)).toEqual([])
    // A room followed unasked is followed a moment later, as on a busy computer: once the node and its files went.
    const find = present(Object.getOwnPropertyDescriptor(Joins.prototype, 'find')).value as Joins['find']
    const followed: string[] = []
    const slow = vi.spyOn(Joins.prototype, 'find').mockImplementation(function (this: Joins, ...asked) {
      followed.push(asked[1])
      setTimeout(() => {
        find.apply(this, asked)
      }, 100)
    })
    b.online()
    const copy = copyIdOf(held.room, stay, TRIP)
    await until('the laptop made its copy', () => keptCopyOf(b) === copy && heldAs(b) === null)
    expect(followed).toEqual([])
    slow.mockRestore()
    await requestAt(b)
    expect(b.service.peek(TRIP)).toBeNull()
    expect(acceptsOfBea(held.room)).toEqual([stay])
    await copyThenRequest(b, held.room, stay)
  }, 30_000)

  // #2411: the relay stored her accept and the line went before its answer came, so the laptop still holds it as unsent.
  it('with her accept stored by the relay and its answer lost, says the yes once', async () => {
    const a = start('ana')
    let losing = true
    const actor = testActor(bea, beaLaptop, 'Bea Sousa')
    const lost = (message: unknown): unknown[] => {
      const room = a.service.peek(TRIP)?.room
      if (!losing || room === undefined || acceptsOfBea(room).length === 0) return [message]
      losing = false
      b.offline()
      return []
    }
    const b = member({ actor, relay: relay.address, text: EMPTY_WORKSPACE, clock: () => Date.now(), roots, instance, hears: lost })
    members.push(b)
    void b.service.settle()
    await shareWithBea(a)
    expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
    await until('the answer to her accept was lost', () => !losing)
    const node = present(b.service.peek(TRIP))
    expect(node.state.pending).toHaveLength(1)
    b.online()
    await until('the laptop has nothing left to send', () => node.settled && node.state.pending.length === 0)
    expect(acceptsOfBea(node.room)).toHaveLength(1)
  }, 30_000)

  // Case 6.
  it('after Ana changed what she may do, carries on in the same stay: nothing is marked, asked or signed again', async () => {
    const [a, b] = [start('ana'), start('bea')]
    const { held, stay } = await acceptedByBea(a, b)
    await until('the relay holds her accept', () => acceptsOfBea(held.room).length === 1)
    const node = b.service.peek(TRIP)
    b.offline()
    expect(await a.service.network({ do: 'role', node: TRIP, person: bea.key, role: 'view' })).toEqual({ ok: true, node: TRIP })
    await until('the relay holds the change', () => a.service.peek(TRIP)?.state.pending.length === 0)
    b.online()
    await until('the laptop hears she can only view', () => heldAs(b)?.role === 'view' && b.service.peek(TRIP)?.caughtUp === true)
    await b.service.settle()
    expect(b.service.peek(TRIP)).toBe(node)
    expect(sharedRoomOf(b.db, TRIP)?.stay).toBe(stay)
    expect(b.db.prepare('SELECT count(*) FROM shared_stays_ended').pluck().get()).toBe(0)
    expect((await b.service.state()).requests).toEqual([])
    expect(acceptsOfBea(held.room)).toEqual([stay])
  }, 30_000)
})

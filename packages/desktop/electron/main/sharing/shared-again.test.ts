// A node shared by a handle, taken back, and shared again (docs/plans/kept-copy.md, step 4; #2346): one that still
// waited for the other person's answer goes from their computer whole, and one they had opened arrives again as a
// first share does, a request that they accept, beside the copy they kept, which stays as it is. Over a real relay
// and an instance that answers from a list. Every person and text is invented.

import { existsSync } from 'node:fs'
import { HOME_BLOCK_ID, present } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { HANDLERS } from '../ipc/registry.js'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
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

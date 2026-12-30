// A node shared by a handle, taken back, and shared again (docs/plans/network.md, rules 18 and 19): one that still
// waited for the other person's answer goes from their computer whole, and a copy they kept goes live again when the
// owner shares the node with them once more, and takes what they missed. Over a real relay and an instance that
// answers from a list. Every person and text is invented.

import { existsSync } from 'node:fs'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { getOrCreateToday } from '../services/calendar-dates.js'
import { unplacedNodes } from '../services/shared-placed.js'
import { nodeDir } from './node-store.js'
import { heldAs } from './test-endings.js'
import { acceptRequest, readInbox, requestAt, testInstance } from './test-instance.js'
import { EMPTY_WORKSPACE, FERRY, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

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

function start(name: 'ana' | 'bea'): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const made = member({ actor, relay: relay.address, text: name === 'ana' ? TRIP_WORKSPACE : EMPTY_WORKSPACE, clock: () => Date.now(), roots, instance })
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

  it('leaves Bea a copy once she had opened it, which goes live again when Ana shares it with her once more', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
    await until('Ana reads that Bea has it', async () => (await a.service.nodes())[0]?.members.find(({ person }) => person === bea.key)?.waiting === undefined)
    // Bea gave the node no place: her outline holds it nowhere, and no file of hers writes it.
    await until('Bea’s index holds the node', () => b.text(FERRY) === 'Book the ferry')
    expect(unplacedNodes(b.db)).toEqual(new Set([TRIP]))
    expect(b.sharedFile(TRIP)).toBe('')
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Bea keeps a copy', () => heldAs(b)?.state === 'ended' && b.service.peek(TRIP) === null)
    // The copy has no document behind it now, so it is put on today's page, and its file holds it from there.
    expect(unplacedNodes(b.db)).toEqual(new Set())
    expect(b.sharedFile(TRIP)).toContain('Book the ferry')
    const places = b.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? AND parent_id != ?').pluck().all(TRIP, SHARED_BLOCK_ID)
    expect(places).toEqual([getOrCreateToday(b.ctx).dayId])
    a.window(TRIP).type(FERRY, 0, 'Early: ')
    await until('Ana’s words are in her index', () => a.text(FERRY)?.startsWith('Early: ') === true)
    expect(b.text(FERRY)).toBe('Book the ferry')
    // Shared once more, it needs no second answer from Bea: the copy is where she put it, and its room is followed as her Aleph reads the invitation.
    await shareWithBea(a)
    await until('Bea’s copy is live again', async () => {
      expect(await readInbox(b)).toEqual([])
      return heldAs(b)?.state === 'open' && b.service.peek(TRIP)?.writing() !== null
    })
    await until('the invitation is answered', async () => (await readInbox(b)).length === 0 && instance.inbox(bea.key).length === 0)
    await until('Bea reads what she missed', () => b.text(FERRY)?.startsWith('Early: ') === true)
    expect(heldAs(b)).toEqual({ state: 'open', role: 'edit' })
    expect((await b.service.state()).ended).toEqual([])
    // Live again, it keeps the place its copy had.
    expect(unplacedNodes(b.db)).toEqual(new Set())
    // And what Bea writes reaches Ana again.
    b.window(TRIP).type(FERRY, 0, 'Bea: ')
    await until('Ana reads Bea’s words', () => a.text(FERRY)?.startsWith('Bea: ') === true)
  }, 30_000)

  it('goes live again on Bea’s computer at once when Ana shares it once more, also when nobody wrote in between', async () => {
    const [a, b] = [start('ana'), start('bea')]
    await shareWithBea(a)
    expect(await acceptRequest(b, await requestAt(b))).toEqual({ ok: true, node: TRIP })
    await until('Ana reads that Bea has it', async () => (await a.service.nodes())[0]?.members.find(({ person }) => person === bea.key)?.waiting === undefined)
    await until('Bea’s index holds the node', () => b.text(FERRY) === 'Book the ferry')
    expect(await a.service.network({ do: 'remove', node: TRIP, person: bea.key })).toMatchObject({ ok: true })
    await until('Bea keeps a copy', () => heldAs(b)?.state === 'ended' && b.service.peek(TRIP) === null)
    // Nobody writes between the removal and the second share, so the epoch the removal started may still wait for the
    // relay on Ana's computer as she names Bea again: Bea is given that epoch's key all the same.
    await shareWithBea(a)
    await until('Bea’s copy is live again', async () => {
      await readInbox(b)
      return heldAs(b)?.state === 'open' && b.service.peek(TRIP)?.writing() !== null
    })
    expect(heldAs(b)).toEqual({ state: 'open', role: 'edit' })
    b.window(TRIP).type(FERRY, 0, 'Bea: ')
    await until('Ana reads Bea’s words', () => a.text(FERRY)?.startsWith('Bea: ') === true)
  }, 30_000)
})

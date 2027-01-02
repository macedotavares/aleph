// A workspace that shares nothing, on a computer where sharing is on
// (docs/plans/shared-node.md, step 6): the service follows it and makes
// nothing. No file in app data, no trigger or table in the index, no socket
// to a relay, and nothing in the folder. Each appears only once a node is
// shared, which the second half shows, so the first half's checks can fail.
// Someone who holds a handle has their inbox read at their instance, where a
// node shared with them is left (docs/plans/network-1-people.md, step 1a.3):
// that takes one request and no line to a relay.

import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { updateBlock } from '../services/block-edits.js'
import { testInstance } from './test-instance.js'
import { FERRY, NOTES, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay | null = null
let one: Member | null = null

afterEach(async () => {
  await one?.close()
  one = null
  await relay?.close()
  relay = null
  removeRoots(roots)
})

/** The temporary tables and triggers the index's connection holds. */
const temporary = (m: Member): string[] => m.db.prepare('SELECT name FROM sqlite_temp_master ORDER BY name').pluck().all() as string[]

describe('a workspace that shares nothing', () => {
  it('gets no file, no trigger and no socket from the service, until a node is shared', async () => {
    relay = await startTestRelay()
    const a = member({ actor: testActor(ana, anaDesktop, 'Ana Lima'), relay: relay.address, text: TRIP_WORKSPACE, clock: () => AT, roots })
    one = a
    const before = temporary(a)

    // Everything a window asks while nothing is shared, and a row written meanwhile.
    expect(await a.service.nodes()).toEqual([])
    expect(await a.service.joins()).toEqual([])
    expect(await a.service.profile()).toEqual({ ready: true, name: 'Ana Lima', relay: relay.address })
    expect(a.service.open(TRIP, 1)).toBeNull()
    a.service.update(TRIP, 1, new Uint8Array([1, 2, 3]))
    a.service.presence(TRIP, new Uint8Array([1]))
    expect(await a.service.invite(TRIP)).toEqual({ ok: false, reason: 'not-shared' })
    updateBlock(a.ctx, NOTES, 'Notes for the trip', null, { labels: 'keep' })
    await a.service.idle()

    expect(existsSync(join(a.indexDir, 'shared'))).toBe(false)
    expect(temporary(a)).toEqual(before)
    expect(a.dials()).toBe(0)
    expect(readdirSync(a.folder)).toEqual(['home.org'])
    expect(a.events).toEqual([])
    expect(a.notes).toEqual([])
    expect(a.db.prepare('SELECT count(*) FROM shared_nodes').pluck().get()).toBe(0)

    // Once a node is shared, each of them is there.
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    expect(existsSync(join(a.indexDir, 'shared', TRIP, 'keys.sealed'))).toBe(true)
    expect(temporary(a).length).toBeGreaterThan(before.length)
    expect(a.dials()).toBe(1)
    expect(existsSync(join(a.folder, '.aleph', 'shared', `${TRIP}.json`))).toBe(true)
    // And another path's write of a shared row is seen, where a row of the member's own is not.
    updateBlock(a.ctx, NOTES, 'Notes for the trip, again', null, { labels: 'keep' })
    expect(a.db.prepare('SELECT count(*) FROM temp.shared_touched').pluck().get()).toBe(0)
    expect(a.text(FERRY)).toBe('Book the ferry')
  }, 30_000)

  it('reads its person’s inbox once and keeps no line to a relay, once they hold a handle others can share with', async () => {
    relay = await startTestRelay()
    const instance = testInstance([{ handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' }])
    const a = member({ actor: testActor(ana, anaDesktop, 'Ana Lima'), relay: relay.address, text: TRIP_WORKSPACE, clock: () => AT, roots, instance })
    one = a
    const before = temporary(a)
    await a.service.settle()
    await a.service.settle()
    await a.service.idle()
    await until('the inbox was read, and a wait for a change in it asked for', () => instance.asked.at(-1)?.endsWith('/inbox/wait') === true)
    expect(a.dials()).toBe(0)
    // The reads the two settles asked for, then one wait, which this instance from before the route answers `not-found`.
    const [read, wait] = [`/v1/people/${ana.key}/inbox/read`, `/v1/people/${ana.key}/inbox/wait`]
    expect(new Set(instance.asked.slice(0, -1))).toEqual(new Set([read]))
    expect(instance.asked.at(-1)).toBe(wait)
    expect(existsSync(join(a.indexDir, 'shared'))).toBe(false)
    expect(existsSync(join(a.root, 'app', 'identity'))).toBe(false)
    expect(temporary(a)).toEqual(before)
    // One note in the folder, which names the instance for a computer approved later.
    expect(readdirSync(a.folder, { recursive: true, encoding: 'utf8' }).sort()).toEqual([
      '.aleph',
      join('.aleph', 'inbox-notes'),
      join('.aleph', 'inbox-notes', `${anaDesktop.key}.json`),
      'home.org',
    ])
    expect(a.notes).toEqual([])
    // The windows are told nothing: there is nothing to show.
    expect(a.events.filter((event) => event.kind !== 'changed')).toEqual([])
    expect(await a.service.state()).toEqual({ nodes: [], joins: [], requests: [], people: [], ended: [] })
  }, 30_000)

  it('asks nothing of anyone with no identity', async () => {
    relay = await startTestRelay()
    const instance = testInstance([])
    const actor = testActor(ana, anaDesktop, 'Ana Lima')
    const a = member({ actor, actorNow: () => null, relay: relay.address, text: TRIP_WORKSPACE, clock: () => AT, roots, instance })
    one = a
    await a.service.settle()
    expect(a.dials()).toBe(0)
    expect(instance.asked).toEqual([])
    expect(await a.service.network({ do: 'find', typed: '@bea' })).toEqual({ ok: false, reason: 'no-identity' })
  }, 30_000)
})

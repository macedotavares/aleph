// A node is shared only once its relay answers (docs/plans/shared-node.md,
// step 9): with the relay out of reach, a share leaves the node as it was and
// says why, and the Share window's question whether the relay answers opens
// no room and changes no node. The relay is step 4's, over a real socket.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { sharedNodeOf } from '../services/shared-guard.js'
import { keptNodes } from './node-store.js'
import { FERRY, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

function anaOn(address: string): Member {
  const made = member({ actor: testActor(ana, anaDesktop, 'Ana Lima'), relay: address, text: TRIP_WORKSPACE, clock: () => AT, roots })
  members.push(made)
  return made
}

const unshared = async (a: Member): Promise<void> => {
  expect(await a.service.nodes()).toEqual([])
  expect(sharedNodeOf(a.db, TRIP)).toBeNull()
  expect(keptNodes(a.indexDir)).toEqual([])
}

describe('a relay out of reach', () => {
  it('leaves the node unshared and says why', async () => {
    const address = relay.address
    await relay.close()
    relay = await startTestRelay()
    const a = anaOn(address)
    expect(await a.service.share(TRIP)).toEqual({ ok: false, reason: 'unreachable' })
    await unshared(a)
  })

  it('answers the window’s question without opening a room, and shares once the relay answers', async () => {
    const a = anaOn(relay.address)
    a.offline()
    expect(await a.service.reach(1)).toEqual({ ok: true, online: false })
    expect(await a.service.share(TRIP)).toEqual({ ok: false, reason: 'unreachable' })
    await unshared(a)
    const heard = a.events.length
    a.online()
    await until('the relay answers', async () => {
      const reached = await a.service.reach(1)
      return reached.ok && reached.online
    })
    expect(a.events.slice(heard).some((event) => event.kind === 'changed')).toBe(true)
    await unshared(a)
    expect(relay.store.roomsOf(ana.key)).toBe(0)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    expect(sharedNodeOf(a.db, TRIP)).toBe(TRIP)
  })

  it('dials at once at the system’s wake, and asks it about the network while a change waits', async () => {
    let wake: () => void = () => {}
    let asked = 0
    const made = member({
      actor: testActor(ana, anaDesktop, 'Ana Lima'),
      relay: relay.address,
      text: TRIP_WORKSPACE,
      clock: () => AT,
      roots,
      system: {
        onWake: (then) => {
          wake = then
        },
        online: () => {
          asked += 1
          return true
        },
      },
    })
    members.push(made)
    expect(await made.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await made.service.nodes())[0]?.opened === true)
    const dials = made.dials()
    wake()
    expect(made.dials()).toBe(dials + 1)
    await until('the line is up again', async () => (await made.service.nodes())[0]?.online === true)
    expect(asked).toBe(0)

    made.offline()
    await until('the line is down', async () => (await made.service.nodes())[0]?.online === false)
    const window = made.window(TRIP)
    window.type(FERRY, 0, 'Today: ')
    await until('the system is asked about its network', () => asked > 0)
  })

  it('closes the line once no window asks and nothing else uses it', async () => {
    const a = anaOn(relay.address)
    await until('the relay answers', async () => {
      const reached = await a.service.reach(1)
      return reached.ok && reached.online
    })
    expect(a.dials()).toBe(1)
    a.service.unreach(1)
    expect(await a.service.reach(2)).toEqual({ ok: true, online: false })
    expect(a.dials()).toBe(2)
  })
})

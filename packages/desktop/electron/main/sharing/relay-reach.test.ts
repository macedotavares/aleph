// A node is shared only once its relay answers (docs/plans/shared-node.md,
// step 9): with the relay out of reach, a share leaves the node as it was and
// says why, and the Share window's question whether the relay answers opens
// no room and changes no node. The relay is step 4's, over a real socket.

import { createServer } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RELAY_FRAME_BYTES, RELAY_PROTOCOLS, type RelayServerMessage } from '@aleph/shared'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { WebSocketServer } from '../../../../relay/src/ws.js'
import { sharedNodeOf } from '../services/shared-guard.js'
import { keptNodes } from './node-store.js'
import type { Wait } from './relay-client.js'
import { FERRY, NOTES, TRIP, TRIP_WORKSPACE, member, quickWait, removeRoots, testActor, until, type Member } from './test-support.js'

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
    expect(await a.service.reach(1)).toEqual({ ok: true, online: false, apart: null })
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

  it('leaves a node as it is when the relay speaks only newer versions, and says that this Aleph is the older side', async () => {
    const a = anaOn(relay.address)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
    const { port } = new URL(relay.address)
    await relay.close()
    // The relay comes back at its address as a later version, which speaks nothing this Aleph knows.
    const first = RELAY_PROTOCOLS.newest + 1
    const challenge: RelayServerMessage = { type: 'challenge', protocol: { oldest: first, newest: first }, challenge: 'ab'.repeat(32) }
    const sockets = new WebSocketServer({ noServer: true, maxPayload: RELAY_FRAME_BYTES })
    const newer = createServer()
    newer.on('upgrade', (request, socket, head) => {
      sockets.handleUpgrade(request, socket, head, (line) => {
        line.send(JSON.stringify(challenge))
      })
    })
    await new Promise<void>((done) => newer.listen(Number(port), '127.0.0.1', done))
    try {
      await until('the line says which side is behind', async () => (await a.service.nodes())[0]?.apart === 'aleph-older')
      a.window(TRIP).type(FERRY, 0, 'Today: ')
      await until('what was written waits', async () => ((await a.service.nodes())[0]?.unsent ?? 0) > 0)
      expect(sharedNodeOf(a.db, TRIP)).toBe(TRIP)
      expect(await a.service.share(NOTES)).toEqual({ ok: false, reason: 'aleph-older' })
    } finally {
      for (const line of sockets.clients) line.terminate()
      await new Promise((done) => newer.close(done))
      relay = await startTestRelay()
    }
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

  it('dials a relay that came back as soon as a window asks or a share is made, through a 30 s wait', async () => {
    // A wait of 15 s or more, and the 4 s a share gives the relay, run at their true length; the rest pass quickly.
    let long = 0
    const wait: Wait = (ms, then) => {
      if (ms < 15_000 && ms !== 4000) return quickWait(ms, then)
      if (ms >= 15_000) long += 1
      const handle = setTimeout(then, ms)
      return () => {
        clearTimeout(handle)
      }
    }
    const a = member({ actor: testActor(ana, anaDesktop, 'Ana Lima'), relay: relay.address, text: TRIP_WORKSPACE, clock: () => AT, roots, wait })
    members.push(a)
    expect(await a.service.share(TRIP)).toEqual({ ok: true })
    const online = async (): Promise<boolean> => (await a.service.nodes())[0]?.online === true
    /** The relay goes out of reach until the line, with nothing to send, waits 30 s to dial again; then it is back. */
    const awayAndBack = async (): Promise<void> => {
      await until('everything is sent', async () => (await online()) && (await a.service.nodes())[0]?.unsent === 0)
      await a.service.peek(TRIP)?.sending
      const before = long
      a.offline()
      await until('the line waits 30 s to dial again', () => long > before)
      a.online()
    }

    await awayAndBack()
    await a.service.reach(1)
    await until(
      'the window hears the relay answers',
      async () => {
        const reached = await a.service.reach(1)
        return reached.ok && reached.online
      },
      4000,
    )
    a.service.unreach(1)

    await awayAndBack()
    expect(await a.service.share(NOTES)).toEqual({ ok: true })
  }, 20_000)

  it('closes the line once no window asks and nothing else uses it', async () => {
    const a = anaOn(relay.address)
    await until('the relay answers', async () => {
      const reached = await a.service.reach(1)
      return reached.ok && reached.online
    })
    expect(a.dials()).toBe(1)
    a.service.unreach(1)
    expect(await a.service.reach(2)).toEqual({ ok: true, online: false, apart: null })
    expect(a.dials()).toBe(2)
  })
})

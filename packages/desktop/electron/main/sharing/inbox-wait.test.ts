// A person's wait at their own instance (docs/formats/instance-api.md, Waiting
// for a change), over a real relay and an instance in the test's process
// (`test-instance.ts`): a node shared by handle reaches someone with Network
// closed and nothing else shared within a few seconds, an instance from before
// the route leaves the reader's own pace standing, a wait that reaches no
// instance backs off, and a stop gives up the wait in hand. Every person is
// invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_TICKS, type NetworkRequest } from '@aleph/shared'
import { ana, anaDesktop, bea, beaLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import type { SystemSignals } from './line-watch.js'
import type { Wait } from './relay-client.js'
import { testInstance, type TestInstance } from './test-instance.js'
import { InboxWait } from './inbox-wait.js'
import { EMPTY_WORKSPACE, TRIP, TRIP_WORKSPACE, member, quickWait, removeRoots, testActor, until, type Member } from './test-support.js'

/** The audit's scope a call is made in, '' outside any. */
const scope = vi.hoisted(() => ({ now: '' }))
vi.mock('../audit.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../audit.js')>()),
  auditScope: <T>(name: string, fn: () => T): T => {
    const before = scope.now
    scope.now = name
    try {
      return fn()
    } finally {
      scope.now = before
    }
  },
}))

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

/** The service's timer at a test's pace, with every wait of a minute or more left to never end: the five-minute read brings nothing. */
const noLongWaits: Wait = (ms, then) => (ms >= 60_000 ? () => undefined : quickWait(ms, then))

/** The computer's wakes, told when the test says so. */
function wakes(): SystemSignals & { wake: () => void } {
  const told: Array<() => void> = []
  return {
    onWake: (then) => void told.push(then),
    online: () => true,
    wake: () => {
      for (const then of told) then()
    },
  }
}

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

const PEOPLE = [
  { handle: 'ana', person: ana, device: anaDesktop, name: 'Ana Lima' },
  { handle: 'bea', person: bea, device: beaLaptop, name: 'Bea Sousa' },
]

function start(name: 'ana' | 'bea', instance: TestInstance, more: { wait?: Wait; system?: SystemSignals } = {}): Member {
  const actor = name === 'ana' ? testActor(ana, anaDesktop, 'Ana Lima') : testActor(bea, beaLaptop, 'Bea Sousa')
  const text = name === 'ana' ? TRIP_WORKSPACE : EMPTY_WORKSPACE
  const made = member({ actor, relay: relay.address, text, clock: () => Date.now(), roots, instance, ...more })
  members.push(made)
  void made.service.settle()
  return made
}

const requestsOf = async (one: Member): Promise<NetworkRequest[]> => (await one.service.state()).requests

describe('a wait at the person’s instance', () => {
  it('brings a node shared by handle to someone with Network closed and nothing shared, within a few seconds', async () => {
    const instance = testInstance(PEOPLE, undefined, { waits: { holdMs: 5000 } })
    const a = start('ana', instance)
    // Bea's five-minute read never comes in this test, and she shares nothing, so no relay has a line to tell her.
    const b = start('bea', instance, { wait: noLongWaits })
    await until('Bea’s Aleph read her inbox', () => instance.count('/inbox/read') >= 1)
    expect(await requestsOf(b)).toEqual([])
    const found = await a.service.network({ do: 'find', typed: '@bea' })
    if (!found.ok || found.person === undefined) throw new Error('Bea was not found')
    expect(await a.service.network({ do: 'share', node: TRIP, person: found.person.person, role: 'edit' })).toEqual({ ok: true, node: TRIP })
    await until('Ana’s invitation is in Bea’s inbox', () => instance.inbox(bea.key).length === 1)
    await until('Bea sees the request', async () => (await requestsOf(b)).length === 1, 3000)
    expect((await requestsOf(b))[0]).toMatchObject({ node: TRIP, title: 'Trip plan', role: 'edit' })
    expect([a.notes, b.notes]).toEqual([[], []])
  }, 30_000)

  it('leaves the reader’s own pace standing at an instance from before the route, and asks it again at a wake', async () => {
    const instance = testInstance(PEOPLE)
    const system = wakes()
    const b = start('bea', instance, { system })
    await until('Bea’s Aleph asked for a wait', () => instance.count('/inbox/wait') === 1)
    await b.service.inbox()
    await b.service.inbox()
    expect(instance.count('/inbox/wait')).toBe(1)
    system.wake()
    await until('the wake asks the route again', () => instance.count('/inbox/wait') === 2)
    expect(b.notes).toEqual([])
  }, 30_000)

  it('tries an instance out of reach again after a while, at longer and longer waits', async () => {
    const instance = testInstance(PEOPLE, undefined, { waits: { holdMs: 5000 } })
    const b = start('bea', instance)
    await until('Bea’s Aleph holds a wait', () => instance.count('/inbox/wait') >= 2)
    instance.away = true
    const before = instance.count('/inbox/wait')
    // 15 seconds, then 30 and 60, pass in a fiftieth of their time: 0.3, 0.6 and 1.2 seconds.
    await new Promise((done) => setTimeout(done, 1500))
    const tries = instance.count('/inbox/wait') - before
    expect(tries).toBeGreaterThanOrEqual(1)
    expect(tries).toBeLessThanOrEqual(4)
    instance.away = false
    await until('the wait is held again', () => instance.count('/inbox/wait') > before + tries, 3000)
    expect(b.notes).toEqual([])
  }, 30_000)

  it('is given up when the service stops, and asks nothing after', async () => {
    const instance = testInstance(PEOPLE, undefined, { waits: { holdMs: 20_000 } })
    const b = start('bea', instance)
    await until('Bea’s Aleph holds a wait', () => instance.count('/inbox/wait') >= 2)
    await b.close()
    members = members.filter((one) => one !== b)
    const asked = instance.asked.length
    await new Promise((done) => setTimeout(done, 300))
    expect(instance.asked).toHaveLength(asked)
  }, 30_000)

  it('is made under a tick’s name, so a probe never waits for it, and the read it leads to is not', async () => {
    const ran: string[] = []
    const ranAs = (what: string): void => void ran.push(`${what}: ${scope.now}`)
    const made = new InboxWait({
      actor: {
        person: bea.key,
        inboxRead: (input) => {
          ranAs('sign')
          return testActor(bea, beaLaptop, 'Bea Sousa').inboxRead(input)
        },
      },
      home: () => {
        ranAs('home')
        return 'aleph.example'
      },
      held: () => {
        ranAs('held')
        return true
      },
      fetch: () => Promise.resolve(Response.json({ result: 'changed', mark: 1 })),
      clock: () => Date.now(),
      wait: () => () => undefined,
      read: () => {
        ranAs('read')
        made.stop()
        return Promise.resolve()
      },
      note: (_what, code) => void ran.push(code),
    })
    // The opening asks `held` and `home` itself first, at a start, a wake or a read, which are work already.
    made.open()
    await until('the wait led to a read', () => ran.some((line) => line.startsWith('read')))
    expect(ran.slice(2)).toEqual(['held: inbox-wait', 'home: inbox-wait', 'sign: inbox-wait', 'read: '])
    expect(AUDIT_TICKS.has('inbox-wait')).toBe(true)
  })
})

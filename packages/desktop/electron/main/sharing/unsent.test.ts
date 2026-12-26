// The changes that wait for the relay, as the main process counts them for
// the "not yet sent" mark (docs/plans/shared-node.md, step 8;
// `unsent.ts`): each window's update is one change, the count a window
// reads is none until the oldest has waited two seconds, whether the line is
// down or the relay doesn't take the records, and it falls to none once the
// relay took them. The relay is step 4's, over a real socket; the service's
// waits pass fifty times faster, so two seconds are 40 ms here.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { FERRY, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'
import { UNSENT_SHOWS_MS } from './unsent.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []

/** The service's waits in a test: a fiftieth of the one asked for (`test-support.ts`). */
const SHOWN_AFTER_MS = UNSENT_SHOWS_MS / 50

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

/** Ana's computer with the trip plan shared and sent whole, and a window on it. */
async function anaSharing(): Promise<{ a: Member; type: (words: string) => void }> {
  const a = member({ actor: testActor(ana, anaDesktop, 'Ana Lima'), relay: relay.address, text: TRIP_WORKSPACE, clock: () => AT, roots })
  members.push(a)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the shared rows', async () => (await a.service.nodes())[0]?.opened === true && a.service.peek(TRIP)?.state.seeded === true)
  const window = a.window(TRIP)
  return {
    a,
    type: (words) => {
      window.type(FERRY, 0, words)
    },
  }
}

const unsent = async (a: Member): Promise<number | undefined> => (await a.service.nodes())[0]?.unsent
const told = (a: Member): number => a.events.filter((event) => event.kind === 'changed').length

describe('the changes that wait for the relay', () => {
  it('are counted once the oldest has waited two seconds with the line down, and none once the relay took them', async () => {
    const { a, type } = await anaSharing()
    a.offline()
    await until('the line is down', async () => (await a.service.nodes())[0]?.online === false)
    const before = told(a)
    const typed = performance.now()
    type('Ask ')
    type('about ')
    type('bikes: ')
    await until('three changes are counted', async () => (await unsent(a)) === 3)
    // The count a window reads was none for the first two seconds: the windows were told once they had passed.
    expect(performance.now() - typed).toBeGreaterThanOrEqual(SHOWN_AFTER_MS)
    expect(told(a)).toBeGreaterThan(before)
    const shown = told(a)
    a.online()
    await until('the relay took them', async () => (await unsent(a)) === 0)
    expect(told(a)).toBeGreaterThan(shown)
  })

  it('are counted while the line is up and the relay hasn’t answered, and none once it took them', async () => {
    const { a, type } = await anaSharing()
    // A record the relay fails on gets an answer that names no request, so this computer waits for one, as for a relay that is slow.
    const put = relay.store.putRecord.bind(relay.store)
    relay.store.putRecord = () => {
      throw new Error('the relay is stalled')
    }
    type('Ask about bikes: ')
    await until('the change is counted', async () => (await unsent(a)) === 1)
    expect((await a.service.nodes())[0]?.online).toBe(true)
    // The relay comes back to itself; the line drops and comes back, and what waited is sent again.
    relay.store.putRecord = put
    a.offline()
    a.online()
    await until('the relay took it', async () => (await unsent(a)) === 0)
  })

  it('tells no window of a change the relay takes in time', async () => {
    const { a, type } = await anaSharing()
    const before = told(a)
    type('Ask about bikes: ')
    await until('the relay took it', () => {
      const node = a.service.peek(TRIP)
      return node !== null && Object.entries(node.state.own).every(([peer, acked]) => (node.document.counters().get(peer) ?? 0) <= acked)
    })
    await new Promise((done) => setTimeout(done, SHOWN_AFTER_MS * 2))
    expect(await unsent(a)).toBe(0)
    expect(told(a)).toBe(before)
  })
})

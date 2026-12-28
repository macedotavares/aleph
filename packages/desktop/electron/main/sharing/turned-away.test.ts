// A request an invitation can't take is turned away (docs/plans/shared-node.md,
// D32 and D33): Ana's Aleph answers a request for an invitation that answered
// someone else, was cancelled or ended, with an answer the node's key signs,
// and Cai's Aleph says which, with the name on Ana's card. The relay keeps the
// answer for Cai, so Cai learns it whenever Cai's Aleph asks again, with Ana's
// away. One relay over a real socket, three computers in one process.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ana, anaDesktop, bea, beaLaptop, cai, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { AT, startTestRelay, type TestRelay } from '../../../../relay/src/test-support/relay.js'
import { INVITATION_MS } from './node-duties.js'
import { EMPTY_WORKSPACE, MAPS, TRIP, TRIP_WORKSPACE, member, removeRoots, testActor, until, type Member } from './test-support.js'

const roots: string[] = []
let relay: TestRelay
let members: Member[] = []
let now = AT

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  now = AT
  relay = await startTestRelay()
})

afterEach(async () => {
  for (const one of members) await one.close()
  members = []
  await relay.close()
  removeRoots(roots)
  vi.useRealTimers()
})

const PEOPLE = {
  ana: () => testActor(ana, anaDesktop, 'Ana Lima'),
  bea: () => testActor(bea, beaLaptop, 'Bea Sousa'),
  cai: () => testActor(cai, caiLaptop, 'Cai Rocha'),
}

function computer(name: keyof typeof PEOPLE, text: string): Member {
  const made = member({ actor: PEOPLE[name](), relay: relay.address, text, clock: () => now, roots })
  members.push(made)
  return made
}

/** Ana's trip plan, shared, and a link to it. */
async function shared(): Promise<{ a: Member; link: string; id: string }> {
  const a = computer('ana', TRIP_WORKSPACE)
  expect(await a.service.share(TRIP)).toEqual({ ok: true })
  await until('the relay holds the room', async () => (await a.service.nodes())[0]?.opened === true)
  const invited = await a.service.invite(TRIP)
  if (!invited.ok) throw new Error(`the invitation was refused: ${invited.reason}`)
  return { a, link: invited.link, id: invited.invitation.id }
}

const answered = async (one: Member): Promise<boolean> => (await one.service.joins())[0]?.state !== 'waiting'

describe('a request an invitation can’t take', () => {
  it('is turned away as used once the invitation answered someone else, with the inviter’s name', async () => {
    const { a, link } = await shared()
    const b = computer('bea', EMPTY_WORKSPACE)
    expect(await b.service.join(link)).toEqual({ ok: true })
    await until('Bea’s index holds the node', () => b.text(MAPS) !== undefined)

    const c = computer('cai', EMPTY_WORKSPACE)
    expect(await c.service.join(link)).toEqual({ ok: true })
    await until('Ana’s Aleph answers Cai', () => answered(c))
    expect(await c.service.joins()).toMatchObject([{ state: 'used', inviter: 'Ana Lima' }])
    expect(c.text(TRIP)).toBeUndefined()
    // Cai is no member: the roster still holds Ana and Bea alone.
    expect((await a.service.nodes())[0]?.members.map((one) => one.person).sort()).toEqual([ana.key, bea.key].sort())
    expect(relay.store.knocks((await c.service.joins())[0]?.room ?? '')).toEqual([])
  })

  it('is turned away as used once the invitation was cancelled', async () => {
    const { a, link, id } = await shared()
    expect(await a.service.cancelInvite(TRIP, id)).toEqual({ ok: true })
    const c = computer('cai', EMPTY_WORKSPACE)
    expect(await c.service.join(link)).toEqual({ ok: true })
    await until('Ana’s Aleph answers Cai', () => answered(c))
    expect(await c.service.joins()).toMatchObject([{ state: 'used', inviter: 'Ana Lima' }])
  })

  it('is turned away as ended once the invitation’s seven days passed', async () => {
    const { link } = await shared()
    now = AT + INVITATION_MS + 60_000
    const c = computer('cai', EMPTY_WORKSPACE)
    expect(await c.service.join(link)).toEqual({ ok: true })
    await until('Ana’s Aleph answers Cai', () => answered(c))
    expect(await c.service.joins()).toMatchObject([{ state: 'ended', inviter: 'Ana Lima' }])
  })

  it('reaches Cai’s Aleph when it starts again, from the relay, with Ana’s Aleph closed', async () => {
    const { a, link, id } = await shared()
    expect(await a.service.cancelInvite(TRIP, id)).toEqual({ ok: true })
    const c = computer('cai', EMPTY_WORKSPACE)
    members.splice(members.indexOf(c), 1)
    c.offline()
    expect(await c.service.join(link)).toEqual({ ok: true })
    await c.service.stop()
    // Cai's request reaches the relay from a second start, and Ana's Aleph answers it.
    const again = member({ actor: PEOPLE.cai(), relay: relay.address, text: '', clock: () => now, roots, workspace: workspaceOf(c) })
    expect(await again.service.joins()).toMatchObject([{ state: 'waiting' }])
    await until('Ana’s Aleph answers Cai', () => answered(again))
    await again.service.stop()
    await a.service.stop()
    // A third start, with nothing of Ana's running: the request reads as turned away, and is asked about no more.
    const third = member({ actor: PEOPLE.cai(), relay: relay.address, text: '', clock: () => now, roots, workspace: workspaceOf(c) })
    members.push(third)
    expect(await third.service.joins()).toMatchObject([{ state: 'used', inviter: 'Ana Lima' }])
    await new Promise((done) => setTimeout(done, 100))
    expect(third.dials()).toBe(0)
  })
})

function workspaceOf(one: Member) {
  return { root: one.root, folder: one.folder, indexDir: one.indexDir, db: one.db, ctx: one.ctx }
}

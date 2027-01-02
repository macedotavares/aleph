// The owner's choice of who can open a node by its link, as the Share window makes it (`link-open.ts`): over the real
// relay and the real instance, with Ana's trip plan, and Cai who comes by its link. Every name is invented.

import { parseLinkPart, type NetworkAction, type NetworkAnswer, type SharedNodeDetails } from '@aleph/shared'
import { isRoomOf } from '@aleph/identity'
import { describe, expect, it } from 'vitest'
import { ana, cai } from '../../../../relay/src/test-support/parties.js'
import { live } from './test-endings.js'
import { again, answers, caiJoins, client, desktopOf, isIn, opened, opensNow, scene, shared, startLinkScene } from './test-link.js'
import { TRIP, TRIP_WORKSPACE, until, type Member } from './test-support.js'

startLinkScene()

const link = (a: Member, over: Partial<Extract<NetworkAction, { do: 'link' }>> = {}): Promise<NetworkAnswer> =>
  a.service.network({ do: 'link', node: TRIP, to: 'link-edit', keep: [], ...over })
const detailsOf = async (a: Member): Promise<SharedNodeDetails> => {
  const [details] = await a.service.nodes()
  if (details === undefined) throw new Error('the node is not shared')
  return details
}
const caiComes = async (a: Member, number = 1): Promise<void> => {
  await caiJoins(live(a), number)
  await until('Ana heard the join', () => isIn(live(a), cai.key))
}
/** The link as its owner copies it, by the room it names and the address before the `#`. */
const copied = async (a: Member) => {
  const said = await a.service.network({ do: 'copy-link', node: TRIP })
  if (!said.ok || said.link === undefined) throw new Error('no link')
  const [address, part = ''] = said.link.split('#')
  const parsed = parseLinkPart(part)
  return { address, part, ours: parsed !== null && isRoomOf(parsed, live(a).room) }
}

describe('opening a node to its link', () => {
  it('answers once whoever has the link can open it, and tells everyone in the node', async () => {
    const a = await shared()
    expect(await detailsOf(a)).not.toHaveProperty('link')
    expect(await link(a)).toEqual({ ok: true, node: TRIP })
    expect(await opensNow(live(a), 1)).toBe(true)
    const details = await detailsOf(a)
    expect(details.link).toBe('link-edit')
    expect(details).not.toHaveProperty('linkWaits')
    expect(details).not.toHaveProperty('linkLeft')
  })

  it('shares a node that isn’t shared yet', async () => {
    const a = desktopOf({ text: TRIP_WORKSPACE })
    expect(await link(a)).toEqual({ ok: true, node: TRIP })
    expect(await opensNow(live(a), 1)).toBe(true)
    expect((await detailsOf(a)).link).toBe('link-edit')
  })

  it('gives one link, which stays the same while what it opens changes', async () => {
    const a = await shared()
    await link(a)
    const first = await copied(a)
    expect(first).toMatchObject({ address: `http://${scene.server.domain}/@ana/${TRIP}`, ours: true })
    await link(a, { to: 'people' })
    expect(await copied(a)).toEqual(first)
  })

  it('is refused with the node as it was while the instance is out of reach', async () => {
    const a = await shared({ instance: { fetch: () => Promise.reject(new TypeError('out of reach')), home: scene.server.domain } })
    expect(await link(a)).toEqual({ ok: false, reason: 'own-instance-away' })
    expect(live(a).state.pending).toEqual([])
    expect(await detailsOf(a)).not.toHaveProperty('link')
  })

  it('is refused while the relay is out of reach', async () => {
    const a = await shared()
    a.offline()
    await until('the line dropped', async () => !(await detailsOf(a)).online)
    expect(await link(a)).toMatchObject({ ok: false, reason: 'unreachable' })
    expect(await detailsOf(a)).not.toHaveProperty('link')
  })
})

describe('closing it', () => {
  it('keeps the people the owner chose of those who came by it, and the link opens nothing', async () => {
    const a = await shared()
    await link(a)
    await caiComes(a)
    expect((await detailsOf(a)).members.find(({ person }) => person === cai.key)).toMatchObject({ role: 'edit', byLink: true })
    expect(await link(a, { to: 'people', keep: [cai.key] })).toEqual({ ok: true, node: TRIP })
    expect(isIn(live(a), cai.key)).toBe(true)
    expect(await opened(live(a), 1)).toBe('not-found')
  })

  it('lets everyone else who came by it go, and names them when the link is turned on again', async () => {
    const a = await shared()
    await link(a)
    await caiComes(a)
    await link(a, { to: 'people' })
    expect(isIn(live(a), cai.key)).toBe(false)
    expect((await detailsOf(a)).linkLeft).toMatchObject([{ person: cai.key }])
    await link(a, { reset: true })
    expect(await detailsOf(a)).not.toHaveProperty('linkLeft')
  })

  it('says what it waits for while the instance is away, and finishes once it answers', async () => {
    const a = await shared()
    await link(a)
    let away = true
    scene.reach = () => !away
    const closing = link(a, { to: 'people' })
    await until('the details say the instance is waited for', async () => (await detailsOf(a)).linkWaits === 'instance')
    away = false
    const next = await again(a)
    await until('the instance closed it', async () => (await opened(live(next), 1)) === 'not-found')
    await until('nothing is waited for', async () => !('linkWaits' in (await detailsOf(next))))
    await closing
    expect(answers(live(next)).at(-1)).toBe('nothing')
  }, 40_000)
})

describe('a reset', () => {
  it('makes another link, ends the one before, and keeps everyone', async () => {
    const a = await shared()
    await link(a)
    await caiComes(a)
    const before = await copied(a)
    await link(a, { keep: [cai.key], reset: true })
    expect((await copied(a)).part).not.toBe(before.part)
    expect(await opensNow(live(a), 2)).toBe(true)
    expect(await opened(live(a), 1)).toBe('no key')
    expect(isIn(live(a), cai.key)).toBe(true)
  })

  it('goes with a removal when the owner asks, so whoever is removed can’t come back by the link', async () => {
    const a = await shared()
    await link(a)
    await caiComes(a)
    expect(await a.service.network({ do: 'remove', node: TRIP, person: cai.key, reset: true })).toEqual({ ok: true, node: TRIP })
    expect(isIn(live(a), cai.key)).toBe(false)
    await until('the new link opens the node under a new key', () => opensNow(live(a), 2))
    expect(live(a).roster()?.epoch).toBeGreaterThan(0)
    expect(await opened(live(a), 1)).toBe('no key')
  })
})

describe('a stop of the sharing', () => {
  const served = async (): Promise<string> => {
    const found = await client().readLink({ params: { person: ana.key, node: TRIP } })
    return found.ok ? 'open' : found.code
  }

  it('closes the link at the instance', async () => {
    const a = await shared()
    await link(a)
    expect(await a.service.network({ do: 'stop', node: TRIP })).toMatchObject({ ok: true })
    await until('the link is closed', async () => (await served()) === 'not-found')
    expect(await a.service.nodes()).toEqual([])
  })

  it('closes it at the next start where the instance was away', async () => {
    const a = await shared()
    await link(a)
    scene.reach = () => false
    await a.service.network({ do: 'stop', node: TRIP })
    expect(await served()).toBe('open')
    scene.reach = () => true
    await again(a)
    await until('the link is closed', async () => (await served()) === 'not-found')
  })

  it('leaves the link open when the stop is taken back', async () => {
    const a = await shared()
    await link(a)
    expect(await a.service.network({ do: 'stop', node: TRIP, hold: true })).toMatchObject({ ok: true })
    expect(await a.service.network({ do: 'take-back-stop', node: TRIP })).toMatchObject({ ok: true })
    await until('the node is back', async () => (await a.service.nodes()).length === 1)
    await live(a).idle()
    expect(await opensNow(live(a), 1)).toBe(true)
    expect((await detailsOf(a)).link).toBe('link-edit')
  })
})

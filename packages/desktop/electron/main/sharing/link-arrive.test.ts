// A node's private link opened in someone's Aleph (`link-arrive.ts`): over the real relay and the real instance, with
// Ana's trip plan and Cai, who was sent its link and has nothing shared and no handle. Ana's computers are off for as
// long as the link is open, unless a test says otherwise. Every name is invented.

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NetworkAnswer, NetworkRequest } from '@aleph/shared'
import { linkKeysOf, linkSecretOf } from '@aleph/identity'
import { ana, cai, caiDesktop, caiLaptop } from '../../../../relay/src/test-support/parties.js'
import { InboxReader } from './inbox-reader.js'
import { live } from './test-endings.js'
import { again, answers, caiOf, isIn, opened, scene, seedOf, shared, startLinkScene } from './test-link.js'
import { sharedWith } from './test-release.js'
import { copiedWorkspace, FERRY, MAPS, testActor, TRIP, until, type Member } from './test-support.js'

startLinkScene()
// A computer's start, a release and a wait each take a second of the clock.
vi.setConfig({ testTimeout: 30_000 })
afterEach(() => {
  vi.restoreAllMocks()
})

type Opens = 'link-edit' | 'link-view' | 'people'

/** Ana's link, as the node's owner copies it, with the node opened to `to`. */
async function linkOf(a: Member, to: Opens = 'link-edit'): Promise<string> {
  expect(await a.service.network({ do: 'link', node: TRIP, to, keep: [] })).toEqual({ ok: true, node: TRIP })
  await until('nothing of the link waits', () => live(a).state.pending.length === 0)
  const copied = await a.service.network({ do: 'copy-link', node: TRIP })
  if (!copied.ok || copied.link === undefined) throw new Error('no link')
  return copied.link
}
const open = (one: Member, link: string): Promise<NetworkAnswer> => one.service.network({ do: 'open-link', link })
const shutDown = async (one: Member): Promise<void> => {
  await one.service.stop()
}
const joinsOf = async (one: Member) => (await one.service.state()).joins
const nodeFiles = (one: Member): string => join(one.indexDir, 'shared', TRIP)
/** The refusal's reason alone, with whose node it is checked to be Ana's. */
function why(answer: NetworkAnswer): string {
  if (answer.ok) return 'opened'
  if (answer.from !== undefined) expect(answer.from.person).toBe(ana.key)
  return answer.reason
}

describe('a link that lets people edit', () => {
  it('opens the node with every computer of its owner’s off, and what is typed there reaches her', async () => {
    const a = await shared()
    const link = await linkOf(a)
    await shutDown(a)
    const c = caiOf()
    expect(await open(c, link)).toEqual({ ok: true, node: TRIP })
    expect(c.text(FERRY)).toBe('Book the ferry')
    c.window(TRIP).type(MAPS, 0, 'Fold ')
    await until('Cai sent it', () => live(c).unsent.count() === 0)
    const back = await again(a)
    await until('Ana reads it', () => back.text(MAPS) === 'Fold The harbour map')
    // Who came is named by the card they wrote into the node, since no instance knows them.
    await until('Ana has Cai’s card', () => live(back).document.members().has(cai.key))
    expect((await back.service.nodes())[0]?.members).toContainEqual(expect.objectContaining({ person: cai.key, byLink: true }))
    // Who the owner is stays known, and nothing is listed as waiting.
    expect(await joinsOf(c)).toEqual([])
    expect((await c.service.state()).people).toMatchObject([{ person: ana.key, handle: 'ana', known: true }])
  })

  it('opens from the address its page gives Aleph, and with words after the link’s part', async () => {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf()
    expect(await open(c, `aleph://link?to=${encodeURIComponent(`${link}/${FERRY}`)}`)).toEqual({ ok: true, node: TRIP })
  })

  it('goes to a node that is here with no request, and says nothing of one that isn’t', async () => {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf()
    expect(await c.service.network({ do: 'open-link', link, here: true })).toEqual({ ok: true })
    expect(existsSync(nodeFiles(c))).toBe(false)
    await open(c, link)
    scene.reach = () => false
    const asked = scene.asked.length
    expect(await c.service.network({ do: 'open-link', link, here: true })).toEqual({ ok: true, node: TRIP })
    expect(await open(c, link)).toEqual({ ok: true, node: TRIP })
    expect(await open(a, link)).toEqual({ ok: true, node: TRIP })
    expect(scene.asked).toHaveLength(asked)
  })

  it('joins once for two presses', async () => {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf()
    expect(await Promise.all([open(c, link), open(c, link)])).toEqual([
      { ok: true, node: TRIP },
      { ok: true, node: TRIP },
    ])
    expect(live(c).log.filter(({ control }) => 'join' in control)).toHaveLength(1)
  })

  it('is there after a restart, and after one before the node’s rows were made', async () => {
    const a = await shared()
    const link = await linkOf(a)
    await shutDown(a)
    const c = caiOf()
    await open(c, link)
    const next = await again(c)
    await until('the node is heard again', () => live(next).caughtUp)
    expect(next.text(FERRY)).toBe('Book the ferry')
    expect((await next.service.nodes())[0]).toMatchObject({ node: TRIP, role: 'edit', owner: ana.key })
  })

  it('takes the node to the person’s other computer, with its owner’s off', async () => {
    const a = await shared()
    const link = await linkOf(a)
    await shutDown(a)
    const c = caiOf({ actor: testActor(cai, caiLaptop, 'Cai Reis', { devices: () => [caiDesktop.key] }) })
    await open(c, link)
    c.place(TRIP)
    await c.service.settle()
    c.saveFiles()
    const other = caiOf({ actor: testActor(cai, caiDesktop, 'Cai Reis'), workspace: copiedWorkspace(c, scene.roots), writes: () => false })
    await other.service.settle()
    await until('the other computer holds the node’s key', () => (other.service.peek(TRIP)?.keys.epochs.size ?? 0) > 0)
    await until('its rows are whole', () => live(other).caughtUp)
    expect(other.text(FERRY)).toBe('Book the ferry')
  })
})

describe('a join that waits for its relay', () => {
  /** Cai's laptop after the link was opened with the relay away. */
  async function waiting(): Promise<{ c: Member; link: string; a: Member }> {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf()
    c.offline()
    expect(await open(c, link)).toMatchObject({ ok: true, joining: live(a).room })
    return { c, link, a }
  }

  it('is listed with whose node it is, goes once the relay answers, and survives a restart', async () => {
    const { c, a } = await waiting()
    await shutDown(a)
    expect(await joinsOf(c)).toMatchObject([{ state: 'waiting', byLink: true }])
    const next = await again(c)
    expect((await joinsOf(next)).length).toBeLessThanOrEqual(1)
    await until('the node landed', () => next.text(FERRY) === 'Book the ferry')
    expect(await joinsOf(next)).toEqual([])
  })

  it('goes as the line comes back', async () => {
    const { c } = await waiting()
    c.online()
    await until('the node landed', () => c.text(FERRY) === 'Book the ferry')
    expect(live(c).state).toMatchObject({ stage: 'open', opened: true })
  })

  it('can be given up, which leaves nothing of it', async () => {
    const { c } = await waiting()
    await c.service.dismissJoin((await joinsOf(c))[0]?.room ?? '')
    await until('its files went', () => !existsSync(nodeFiles(c)))
    expect(await joinsOf(c)).toEqual([])
  })

  it('given up while the window still waits answers so', async () => {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf()
    c.offline()
    const opening = open(c, link)
    await until('the join waits', async () => (await joinsOf(c)).length === 1)
    await c.service.dismissJoin(live(a).room)
    expect(why(await opening)).toBe('cancelled')
  })

  it('made under a turn that has passed is listed as closed, and the link opens the node again', async () => {
    const { c, a, link } = await waiting()
    await linkOf(a, 'people')
    await linkOf(a)
    c.online()
    await until('the relay refused it', async () => (await joinsOf(c))[0]?.state === 'closed')
    await until('its files went', () => !existsSync(nodeFiles(c)))
    const next = await again(c)
    expect(await joinsOf(next)).toMatchObject([{ state: 'closed', byLink: true }])
    expect(await open(next, link)).toEqual({ ok: true, node: TRIP })
    expect(await joinsOf(next)).toEqual([])
  })

  it('whose refusal a stop came in the middle of is taken off at the next start', async () => {
    const { c } = await waiting()
    await shutDown(c)
    const path = join(nodeFiles(c), 'state.json')
    writeFileSync(path, JSON.stringify({ ...(JSON.parse(readFileSync(path, 'utf8')) as object), pending: [] }))
    const next = await again(c)
    expect(existsSync(nodeFiles(next))).toBe(false)
    expect(await joinsOf(next)).toEqual([])
  })
})

describe('a link that opens nothing here', () => {
  it('for reading says so, and makes nothing', async () => {
    const { a } = await sharedWith()
    const link = await linkOf(a, 'link-view')
    await until('the instance holds what was released', async () => (await opened(live(a), 1)) === 'release', 20_000)
    const c = caiOf()
    expect(why(await open(c, link))).toBe('link-views')
    expect(existsSync(nodeFiles(c))).toBe(false)
  })

  it('for people alone says whose node it is', async () => {
    const a = await shared()
    await linkOf(a)
    const link = await linkOf(a, 'people')
    const answer = await open(caiOf(), link)
    expect(answer).toMatchObject({ ok: false, reason: 'link-nothing', from: { person: ana.key, handle: 'ana', domain: scene.server.domain } })
    expect(answer).not.toHaveProperty('invited')
  })

  it('names the invitation that waits, where its owner shared the node with this person by name', async () => {
    const a = await shared()
    const link = await linkOf(a, 'people')
    const from = { person: ana.key, name: 'Ana Lima', handle: 'ana', domain: scene.server.domain, known: false, blocked: false }
    const request: NetworkRequest = { room: live(a).room, node: TRIP, title: 'Trip plan', role: 'edit', from }
    const held = vi.spyOn(InboxReader.prototype, 'requests').mockReturnValue([{ ...request, room: cai.key, node: FERRY }, request])
    expect(await open(caiOf(), link)).toMatchObject({ ok: false, reason: 'link-nothing', invited: request.room })
    // Somebody else's invitation to a node of the same id is none of Ana's.
    held.mockReturnValue([{ ...request, from: { ...from, person: cai.key } }])
    expect(await open(caiOf(), link)).not.toHaveProperty('invited')
  })

  it('that was made again says its owner made a new one', async () => {
    const a = await shared()
    const link = await linkOf(a)
    await a.service.network({ do: 'link', node: TRIP, to: 'link-edit', keep: [], reset: true })
    await until('the new link is open', () => live(a).state.pending.length === 0 && answers(live(a)).length > 1)
    expect(why(await open(caiOf(), link))).toBe('link-reset')
  })

  it('with a handle nobody has, an instance that is away, or no name on the card', async () => {
    const a = await shared()
    const link = await linkOf(a)
    expect(why(await open(caiOf(), link.replace('/@ana/', '/@nobody/')))).toBe('nobody')
    expect(why(await open(caiOf({ actor: testActor(cai, caiLaptop, null) }), link))).toBe('no-name')
    scene.reach = () => false
    expect(why(await open(caiOf(), link))).toBe('instance-away')
    expect(why(await open(caiOf(), 'https://aleph.example/@ana'))).toBe('bad-link')
  })
})

describe('an instance that lies', () => {
  /** What Cai's computer asks the instance with, where `change` has its hand in what the link answers. */
  const hand = (change: (kept: Record<string, unknown>) => unknown) => ({
    fetch: (async (url, init) => {
      const answer = await fetch(url, init)
      if (!new URL(url instanceof Request ? url.url : String(url)).pathname.includes('/links/') || !answer.ok) return answer
      return new Response(JSON.stringify(change((await answer.json()) as Record<string, unknown>)), { status: 200, headers: answer.headers })
    }) as typeof fetch,
    home: scene.server.domain,
  })

  it('is refused for a room of its own, before the relay hears of it', async () => {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf({ instance: hand((kept) => ({ ...kept, open: { ...(kept['open'] as object), issuer: cai.key } })) })
    expect(why(await open(c, link))).toMatch(/^(link-refused|instance-away)$/u)
    expect(existsSync(nodeFiles(c))).toBe(false)
  })

  it('gets a join made under a turn that has passed, which the relay refuses, and the person is told', async () => {
    const a = await shared()
    const link = await linkOf(a)
    let first: Record<string, unknown> | null = null
    const instance = hand((kept) => (first ??= kept))
    const early = caiOf({ instance })
    early.offline()
    await open(early, link)
    await linkOf(a, 'people')
    await linkOf(a)
    // A computer that never saw the later answer.
    const c = caiOf({ instance })
    expect(why(await open(c, link))).toBe('link-changed')
    await until('its files went', () => !existsSync(nodeFiles(c)))
    expect(await joinsOf(c)).toEqual([])
  })

  it('is refused for an answer older than the one seen here, also after a restart', async () => {
    const a = await shared()
    const link = await linkOf(a)
    let first: Record<string, unknown> | null = null
    let replay = false
    const instance = hand((kept) => {
      first ??= kept
      return replay ? first : kept
    })
    const c = caiOf({ instance })
    // Seen under one turn and then a later one, with the relay away and each join given up.
    c.offline()
    expect(why(await open(c, link))).toBe('opened')
    await linkOf(a, 'people')
    await linkOf(a)
    expect(why(await open(c, link))).toBe('opened')
    await c.service.dismissJoin(live(a).room)
    await until('its files went', () => !existsSync(nodeFiles(c)))
    replay = true
    expect(why(await open(c, link))).toBe('link-older')
    expect(why(await open(await again(c, { instance }), link))).toBe('link-older')
  })
})

describe('what it keeps', () => {
  const filesUnder = (dir: string): string[] =>
    existsSync(dir) ? readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? filesUnder(join(dir, name)) : [join(dir, name)])) : []

  it('is never the link, its secret or a key made from it: in no file, log, state or answer', async () => {
    const lines: string[] = []
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const)
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(format(...args)))
    const a = await shared()
    const link = await linkOf(a)
    const secret = linkSecretOf(seedOf(live(a)), 1)
    const made = linkKeysOf(secret, live(a).room)
    const c = caiOf({ toConsole: true })
    c.offline()
    const said: unknown[] = [await open(c, link), await c.service.state()]
    const forms = [
      link.slice(link.indexOf('#') + 1),
      ...[secret, made.seed, made.live].flatMap((one) => [Buffer.from(one).toString('hex'), Buffer.from(one).toString('base64url')]),
    ]
    const leaks = (text: string): string[] => forms.filter((form) => text.includes(form))
    const inFiles = (): string[] =>
      filesUnder(c.root).filter((path) => {
        const bytes = readFileSync(path)
        return leaks(bytes.toString('latin1')).length > 0 || [secret, made.seed, made.live].some((one) => bytes.includes(Buffer.from(one)))
      })
    // While the join waits, and once the node is here.
    expect(filesUnder(nodeFiles(c)).some((path) => path.endsWith('keys.sealed'))).toBe(true)
    expect(inFiles()).toEqual([])
    c.online()
    await until('the node landed', () => c.text(FERRY) === 'Book the ferry')
    said.push(await c.service.state(), c.events)
    await shutDown(c)
    expect(inFiles()).toEqual([])
    expect(leaks(JSON.stringify(said) + lines.join('\n'))).toEqual([])
  })
})

describe('someone the owner knows', () => {
  it('who was named already comes in by the link with nothing added', async () => {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf()
    await open(c, link)
    await until('Ana heard the join', () => isIn(live(a), cai.key))
    // Ana keeps Cai as she closes the link, so he is named, and his computer starts over.
    await a.service.network({ do: 'link', node: TRIP, to: 'people', keep: [cai.key] })
    await linkOf(a)
    const fresh = caiOf()
    expect(await open(fresh, link)).toEqual({ ok: true, node: TRIP })
    expect(
      live(fresh)
        .roster()
        ?.members.filter(({ person }) => person === cai.key),
    ).toHaveLength(1)
  })

  it('who came by the link and was let go comes in again by it once it is open', async () => {
    const a = await shared()
    const link = await linkOf(a)
    const c = caiOf()
    await open(c, link)
    await until('Ana heard the join', () => isIn(live(a), cai.key))
    await linkOf(a, 'people')
    await until('Cai’s Aleph heard it', () => c.service.peek(TRIP) === null)
    await linkOf(a)
    expect(await open(c, link)).toEqual({ ok: true, node: TRIP })
    await until('the rows are back', () => c.text(FERRY) === 'Book the ferry')
  })
})

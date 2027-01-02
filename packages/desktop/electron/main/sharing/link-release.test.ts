// What a private link that lets people view opens (docs/plans/network-2-links.md, 2b, A release for the link), over the
// real relay and the real instance: the node as Ana last released it, made by one of their computers and read by
// someone who has nothing but the link. Every name is invented.

import { isRoomOf, linkKeysOf, linkPartOf, nodeLinkOf, openLinkRelease, unsealLinkRelease, type AudienceInput } from '@aleph/identity'
import { parseLinkPart, type LinkAnswer, type LinkRelease, type PublishFailure } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { ana } from '../../../../relay/src/test-support/parties.js'
import { readNode } from '../published/plan.js'
import type { PublicNodes } from './audience.js'
import { releaseAgain } from './link.js'
import type { LinkDeps } from './link-instance.js'
import type { LiveNode } from './node.js'
import { live } from './test-endings.js'
import { again, answers, claimAna, client, decide, laptopOf, linkEdit, opensNow, scene, seedOf, send, shared, startLinkScene } from './test-link.js'
import { MAPS, TRIP, until, type Member, type MemberOptions } from './test-support.js'

startLinkScene()

/** Ana's public nodes as the publishing service reads them, from the workspace of the computer `of` names. `made` counts the releases read. */
function reading(of: () => Member): PublicNodes & { made: number; refuses: PublishFailure | null } {
  const notes = {
    made: 0,
    refuses: null as PublishFailure | null,
    on: () => null,
    read: () => Promise.resolve(null),
    release: async (node: string) => {
      notes.made += 1
      if (notes.refuses !== null) return { ok: false as const, reason: notes.refuses }
      const known = { author: ana.key, isPublished: () => false, publishedAt: Date.now(), touched: () => false }
      const read = await readNode(() => of().ctx, node, known)
      return read.ok ? { ok: true as const, value: read.value.bodies } : read
    },
  }
  return notes
}

type Notes = ReturnType<typeof reading>

/** Ana's trip plan shared from their desktop, which can release it. */
async function sharedWith(options: Partial<MemberOptions> = {}): Promise<{ a: Member; notes: Notes }> {
  const at: { one?: Member } = {}
  const notes = reading(() => {
    if (at.one === undefined) throw new Error('the desktop isn’t there yet')
    return at.one
  })
  at.one = await shared({ publicNodes: notes, ...options })
  return { a: at.one, notes }
}

const linkView = (node: LiveNode, number: number): AudienceInput => ({ audience: 'link-view', link: nodeLinkOf(seedOf(node), number) })

/** What the instance serves of the node's link, and its release's bytes where it has one. */
async function there(): Promise<{ answer: LinkAnswer; sealed: Uint8Array | null } | null> {
  const params = { person: ana.key, node: TRIP }
  const found = await client().readLink({ params })
  if (!found.ok) return null
  const bytes = await client().readLinkRelease({ params })
  return { answer: found.value.answer, sealed: bytes.ok ? new Uint8Array(Buffer.from(bytes.value.sealed, 'base64')) : null }
}

/** The release someone with link number `number` reads, or why they read none. */
async function read(node: LiveNode, number = 1): Promise<LinkRelease | string> {
  const params = { person: ana.key, node: TRIP }
  const found = await client().readLink({ params })
  if (!found.ok) return found.code
  const { open, answer } = found.value
  const part = parseLinkPart(linkPartOf(seedOf(node), number))
  const bytes = await client().readLinkRelease({ params })
  if (part === null || !isRoomOf(part, open.issuer) || answer.opens !== 'release' || !bytes.ok) return answer.opens
  const sealed = new Uint8Array(Buffer.from(bytes.value.sealed, 'base64'))
  const check = await openLinkRelease({ open, answer, sealed, under: linkKeysOf(part.secret, open.issuer).release })
  return check.ok ? check.release : check.reason
}
const textsOf = (release: LinkRelease | string): string[] => (typeof release === 'string' ? [release] : release.blocks.map(({ content }) => content))
const numberOf = (release: LinkRelease | string): number | string => (typeof release === 'string' ? release : release.number)

/** The link opens release `number`, and this computer has said so in the log and owes nothing. */
const settled = async (one: Member, number: number, link = 1): Promise<void> => {
  await until(`the link opens release ${String(number)}`, async () => numberOf(await read(live(one), link)) === number)
  await until('the log says so', () => live(one).state.pending.length === 0 && answers(live(one)).at(-1) === 'release')
  await live(one).idle()
}

const depsOf = (notes: Notes): LinkDeps => ({ people: { home: () => scene.server.domain, held: () => true, fetch: send }, publicNodes: notes })

/** Ana types at the start of the maps' row, and their index has it. */
async function typesInMaps(a: Member, words: string): Promise<void> {
  a.window(TRIP).type(MAPS, 0, words)
  await until('the index has the words', () => a.text(MAPS)?.startsWith(words) === true)
}

describe('a link that views', () => {
  it('opens the node as it was released, with every computer of Ana’s off, and nothing typed since', async () => {
    const { a, notes } = await sharedWith()
    const before = a.text(MAPS)
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    await typesInMaps(a, 'Unreleased ')
    a.offline()
    const release = await read(live(a))
    expect(textsOf(release)).toContain(before)
    expect(textsOf(release).join(' ')).not.toContain('Unreleased')
    expect(typeof release === 'string' ? [] : Object.keys(release.blocks[0] ?? {})).not.toContain('sig')
    expect(await read(live(a), 2)).toBe('wrong-key')
    expect(notes.made).toBe(1)
    expect(answers(live(a))).toEqual(['release'])
  })

  it('closes the live node that the same link opened before, and gives no key of it', async () => {
    const { a } = await sharedWith()
    decide(live(a), linkEdit(live(a), 1))
    await until('the link opens the live node', () => opensNow(live(a), 1))
    scene.asked = []
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    expect(scene.asked.filter((what) => what !== 'read').slice(0, 2)).toEqual(['nothing', 'release'])
  })

  it('makes no second release while nothing asks for one, at a start or on a new line', async () => {
    const { a, notes } = await sharedWith()
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    a.offline()
    a.online()
    await until('the line is back', () => live(a).caughtUp)
    await live(a).idle()
    const next = await again(a, { publicNodes: notes })
    await until('the log is whole', () => live(next).caughtUp)
    await settled(next, 1)
    expect(notes.made).toBe(1)
    expect(answers(live(next))).toEqual(['release'])
  })

  it('opens a new release, with what changed since, when it was closed and is opened again', async () => {
    const { a } = await sharedWith()
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    decide(live(a), { audience: 'people' })
    await until('the link opens nothing', async () => (await read(live(a))) === 'not-found')
    await typesInMaps(a, 'Folded ')
    decide(live(a), linkView(live(a), 1))
    await settled(a, 2)
    expect(textsOf(await read(live(a))).some((text) => text.startsWith('Folded '))).toBe(true)
  })

  it('opens nothing for a node that can’t be released, and asks for it once on a line', async () => {
    const { a, notes } = await sharedWith()
    notes.refuses = 'not-publishable'
    decide(live(a), linkView(live(a), 1))
    await until('a release was asked for', () => notes.made === 1)
    await typesInMaps(a, 'More ')
    await until('the words are sent', () => live(a).unsent.count() === 0 && live(a).state.pending.length === 0)
    await live(a).idle()
    expect(await read(live(a))).toBe('not-found')
    expect(notes.made).toBe(1)
  })

  it('opens nothing where the release is longer than the instance takes, and never sends it', async () => {
    await scene.server.restart({ registration: 'open', maxRequestBytes: 16_500 })
    const { a, notes } = await sharedWith()
    decide(live(a), linkView(live(a), 1))
    await until('a release was asked for', () => notes.made === 1)
    await until('Ana’s computer said why', () => a.notes.some((line) => line.includes('too-large')))
    await live(a).idle()
    expect(await read(live(a))).toBe('not-found')
    expect(scene.asked).not.toContain('release')
  })
})

/** What the key someone had by link 1 from `first`'s answer makes of the bytes the instance serves now. */
async function byOldKey(node: LiveNode, first: LinkAnswer): Promise<Uint8Array | string> {
  const now = await there()
  const part = parseLinkPart(linkPartOf(seedOf(node), 1))
  if (part === null || now?.sealed == null || first.opens !== 'release' || now.answer.opens !== 'release') throw new Error('the instance serves no release')
  return unsealLinkRelease({ ...now.answer, box: first.box }, now.sealed, linkKeysOf(part.secret, node.room).release)
}

describe('a release’s key that someone kept (R6)', () => {
  it('opens nothing of the next release', async () => {
    const { a, notes } = await sharedWith()
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    const first = await there()
    if (first === null) throw new Error('the instance serves no release')
    expect(await byOldKey(live(a), first.answer)).toBeInstanceOf(Uint8Array)
    await typesInMaps(a, 'Folded ')
    await releaseAgain(live(a), depsOf(notes))
    await settled(a, 2)
    expect(textsOf(await read(live(a))).some((text) => text.startsWith('Folded '))).toBe(true)
    expect(await byOldKey(live(a), first.answer)).toBe('wrong-key')
  })

  it('opens nothing after a reset, which seals the same release again and releases nothing typed since', async () => {
    const { a, notes } = await sharedWith()
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    const [first, was] = [await there(), await read(live(a))]
    if (first === null) throw new Error('the instance serves no release')
    await typesInMaps(a, 'Unreleased ')
    scene.asked = []
    decide(live(a), linkView(live(a), 2))
    await settled(a, 1, 2)
    expect(await read(live(a), 2)).toEqual(was)
    expect(await byOldKey(live(a), first.answer)).toBe('wrong-key')
    expect(await read(live(a), 1)).toBe('wrong-key')
    expect(notes.made).toBe(1)
    // The write that opens the new link is the one that ends the old, so the release is never nowhere.
    expect(scene.asked).not.toContain('nothing')
  })
})

describe('an instance that lost the release', () => {
  it('is given a new one at the next start', async () => {
    const { a, notes } = await sharedWith()
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    await scene.server.restart({ registration: 'open', wipe: true })
    await claimAna()
    const next = await again(a, { publicNodes: notes })
    await settled(next, 2)
    expect(notes.made).toBe(2)
  })

  it('has a reset make a new one', async () => {
    const { a } = await sharedWith()
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    await scene.server.restart({ registration: 'open', wipe: true })
    await claimAna()
    decide(live(a), linkView(live(a), 2))
    await settled(a, 2, 2)
    expect(await read(live(a), 1)).toBe('wrong-key')
  })
})

describe('a stop while a release is being made', () => {
  const opening: Array<[string, boolean]> = [
    ['a link opened to view', false],
    ['a reset', true],
  ]
  for (const [what, reset] of opening) {
    /** Starts from the link as it stands before the decision, which opened release 1 where it is a reset. */
    const before = async (): Promise<{ a: Member; notes: Notes }> => {
      const made = await sharedWith()
      decide(live(made.a), reset ? linkView(live(made.a), 1) : linkEdit(live(made.a), 1))
      if (reset) await settled(made.a, 1)
      else await until('the link opens the live node', () => opensNow(live(made.a), 1))
      scene.asked = []
      return made
    }
    const link = reset ? 2 : 1

    it.each([1, 2, 3, 4, 5])(`at request %i of ${what}, is finished by the next start`, async (stop) => {
      const { a, notes } = await before()
      scene.reach = (call) => call < stop
      decide(live(a), linkView(live(a), link))
      await until('the desktop did what it could', () => live(a).roster()?.audience?.audience === 'link-view' && live(a).state.pending.length === 0)
      await live(a).idle()
      await a.service.stop()
      scene.reach = () => true
      const next = await again(a, { publicNodes: notes })
      await settled(next, 1, link)
      expect(await read(live(next), reset ? 1 : 2)).toBe('wrong-key')
    })

    it.each([false, true])(`once the instance took ${what}’s release, is finished without another (by Ana’s laptop: %s)`, async (byLaptop) => {
      const { a, notes } = await before()
      const l = byLaptop ? await laptopOf(a) : null
      l?.offline()
      const { made } = notes
      scene.asked = []
      scene.lost = (call) => scene.asked[call - 1] === 'release'
      decide(live(a), linkView(live(a), link))
      await until('the instance has the release', async () => numberOf(await read(live(a), link)) === 1)
      await live(a).idle()
      await a.service.stop()
      const sig = (await there())?.answer.sig
      scene.lost = () => false
      const next = l ?? (await again(a, { publicNodes: notes }))
      l?.online()
      await settled(next, 1, link)
      expect((await there())?.answer.sig).toBe(sig)
      expect(notes.made).toBe(made + (reset ? 0 : 1))
    })
  }
})

describe('two of Ana’s computers', () => {
  it('end at one release when both make it at once', async () => {
    const { a, notes } = await sharedWith()
    const l = await laptopOf(a, { publicNodes: notes })
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    await until('the laptop has the answer', () => answers(live(l)).at(-1) === 'release')
    await Promise.all([live(a).idle(), live(l).idle()])
    const last = (one: Member): string | undefined =>
      live(one)
        .state.controls.flatMap(({ control }) => ('purpose' in control && control.purpose === 'link-answer' ? [control.sig] : []))
        .at(-1)
    await until('both logs end at what the instance serves', async () => {
      const sig = (await there())?.answer.sig
      return last(a) === sig && last(l) === sig
    })
    expect(numberOf(await read(live(a)))).toBe(1)
  })

  it('make one release when one hears of the other’s while it reads the node for its own', async () => {
    const { a, notes } = await sharedWith()
    const at: { laptop?: Member } = {}
    let sentBefore: number | null = null
    const slow: PublicNodes = {
      ...notes,
      release: async (node) => {
        const read = await notes.release(node)
        await until('the laptop hears of the desktop’s release', () => at.laptop !== undefined && answers(live(at.laptop)).includes('release'))
        sentBefore = scene.sent.length
        return read
      },
    }
    at.laptop = await laptopOf(a, { publicNodes: slow })
    const made = notes.release
    // The desktop's own read waits for the laptop's to have begun.
    notes.release = async (node) => {
      const before = notes.made
      const read = await made(node)
      if (before === 0) await until('both read the node', () => notes.made === 2)
      return read
    }
    decide(live(a), linkView(live(a), 1))
    await settled(a, 1)
    // The laptop sends an answer next: the desktop's, which it heard, and none of its own.
    await until('the laptop has looked again', () => sentBefore !== null && scene.sent.length > sentBefore)
    expect(new Set(scene.sent).size).toBe(1)
    expect(numberOf(await read(live(a)))).toBe(1)
  })
})

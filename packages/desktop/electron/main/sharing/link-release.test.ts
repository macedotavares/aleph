// What a private link that lets people view opens (docs/plans/network-2-links.md, 2b, A release for the link), over the
// real relay and the real instance: the node as Ana last released it, made by one of their computers and read by
// someone who has nothing but the link. Every name is invented.

import { linkKeysOf, linkPartOf, unsealLinkRelease } from '@aleph/identity'
import { parseLinkPart, type LinkAnswer } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import type { PublicNodes } from './audience.js'
import { releaseAgain } from './link.js'
import type { LiveNode } from './node.js'
import { live } from './test-endings.js'
import { again, answers, claimAna, decide, laptopOf, linkEdit, opensNow, scene, seedOf, startLinkScene } from './test-link.js'
import { depsOf, linkView, numberOf, read, settled, sharedWith, textsOf, there, typesInMaps, type Notes } from './test-release.js'
import { MAPS, until, type Member } from './test-support.js'

startLinkScene()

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
    expect(new Set(scene.sent).size).toBe(1)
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
      expect(notes.made).toBe(made + (reset ? 0 : 1))
      await a.service.stop()
      const sig = (await there())?.answer.sig
      const sent = new Set(scene.sent)
      scene.lost = () => false
      const next = l ?? (await again(a, { publicNodes: notes }))
      l?.online()
      await settled(next, 1, link)
      expect((await there())?.answer.sig).toBe(sig)
      // The next start reads the node too, to compare it with the release, so what was sent is what counts.
      expect(new Set(scene.sent)).toEqual(sent)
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

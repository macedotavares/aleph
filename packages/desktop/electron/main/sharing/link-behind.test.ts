// What whoever reads a node by its link doesn't have yet (`link-behind.ts`), on both of Ana's computers, over the real
// relay and the real instance. Every name is invented.

import type { ChangeSet, LinkBehind, NetworkAnswer, SharedNodeDetails } from '@aleph/shared'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { trashBlock } from '../services/trash.js'
import { live } from './test-endings.js'
import { again, laptopOf, scene, startLinkScene } from './test-link.js'
import { numberOf, read, reading, settled, sharedWith, textsOf, typesInMaps, type Notes } from './test-release.js'
import { FERRY, MAPS, NOTES, PACK, TRIP, until, type Member } from './test-support.js'

startLinkScene()

const LATEST: LinkBehind = { fresh: 0, changed: 0, gone: 0 }

const detailsOf = async (one: Member): Promise<SharedNodeDetails> => {
  const details = (await one.service.nodes()).find(({ node }) => node === TRIP)
  if (details === undefined) throw new Error('the node is not shared')
  return details
}
const standsAt = async (one: Member, behind: LinkBehind): Promise<void> => {
  await until(`the readers stand at ${JSON.stringify(behind)}`, async () => JSON.stringify((await detailsOf(one)).linkBehind) === JSON.stringify(behind))
}
const release = (one: Member): Promise<NetworkAnswer> => one.service.network({ do: 'release', node: TRIP })

/** Ana's node, open to whoever has its link to view, with its first release made by the desktop. */
async function opened(): Promise<{ a: Member; notes: Notes }> {
  const made = await sharedWith()
  expect(await made.a.service.network({ do: 'link', node: TRIP, to: 'link-view', keep: [] })).toMatchObject({ ok: true })
  await standsAt(made.a, LATEST)
  return made
}

/** Ana's laptop, which reads the node from its own workspace. */
async function laptop(a: Member): Promise<{ l: Member; notes: Notes }> {
  const at: { l?: Member } = {}
  const notes = reading(() => at.l ?? a)
  at.l = await laptopOf(a, { publicNodes: notes })
  return { l: at.l, notes }
}

describe('what the readers of a link that views don’t have', () => {
  it('is counted from the last release, and is nothing once the changes are released', async () => {
    const { a } = await opened()
    await typesInMaps(a, 'Folded ')
    a.indexChanged()
    await standsAt(a, { fresh: 0, changed: 1, gone: 0 })
    expect(textsOf(await read(live(a))).join(' ')).not.toContain('Folded')
    expect(await release(a)).toEqual({ ok: true, node: TRIP })
    expect((await detailsOf(a)).linkBehind).toEqual(LATEST)
    expect(numberOf(await read(live(a)))).toBe(2)
    expect(textsOf(await read(live(a))).join(' ')).toContain('Folded')
  })

  it('counts a node made under it and one taken to the Trash', async () => {
    const { a } = await opened()
    createBlock(a.ctx, 'Sun cream', null, PACK, positionAfterLast(a.db, PACK))
    trashBlock(a.ctx, FERRY)
    a.indexChanged()
    // The list each of them is in changed too: the packing list, and the trip.
    await standsAt(a, { fresh: 1, changed: 2, gone: 1 })
    expect(await release(a)).toMatchObject({ ok: true })
    await standsAt(a, LATEST)
    expect(textsOf(await read(live(a)))).toContain('Sun cream')
  })

  it('is nothing once an edit is taken back', async () => {
    const { a } = await opened()
    await typesInMaps(a, 'X')
    a.indexChanged()
    await standsAt(a, { fresh: 0, changed: 1, gone: 0 })
    a.window(TRIP).erase(MAPS, 0, 1)
    await until('the index has it back', () => a.text(MAPS)?.startsWith('X') === false)
    a.indexChanged()
    await standsAt(a, LATEST)
    expect(numberOf(await read(live(a)))).toBe(1)
  })

  it('is the same on the computer that didn’t make the release, before and after the other releases', async () => {
    const { a } = await opened()
    const { l } = await laptop(a)
    expect(existsSync(join(live(l).dir, 'released.json'))).toBe(false)
    await standsAt(l, LATEST)
    await typesInMaps(a, 'Folded ')
    await until('the laptop has the words', () => l.text(MAPS)?.startsWith('Folded ') === true)
    l.indexChanged()
    await standsAt(l, { fresh: 0, changed: 1, gone: 0 })
    expect(await release(a)).toMatchObject({ ok: true })
    await standsAt(l, LATEST)
  })

  it('is released by the computer that didn’t make the last one', async () => {
    const { a } = await opened()
    const { l } = await laptop(a)
    await typesInMaps(a, 'Folded ')
    await until('the laptop has the words', () => l.text(MAPS)?.startsWith('Folded ') === true)
    expect(await release(l)).toMatchObject({ ok: true })
    await settled(l, 2)
    a.indexChanged()
    await standsAt(a, LATEST)
  })

  it('is known at a start without asking the instance for the release', async () => {
    const { a, notes } = await opened()
    await typesInMaps(a, 'Folded ')
    await until('the words are sent', () => live(a).unsent.count() === 0 && live(a).state.pending.length === 0)
    const next = await again(a, { publicNodes: notes })
    await standsAt(next, { fresh: 0, changed: 1, gone: 0 })
    expect(numberOf(await read(live(next)))).toBe(1)
  })

  it('stays as it was through a new link', async () => {
    const { a } = await opened()
    await typesInMaps(a, 'Folded ')
    a.indexChanged()
    await standsAt(a, { fresh: 0, changed: 1, gone: 0 })
    expect(await a.service.network({ do: 'link', node: TRIP, to: 'link-view', keep: [], reset: true })).toMatchObject({ ok: true })
    await standsAt(a, { fresh: 0, changed: 1, gone: 0 })
    expect(textsOf(await read(live(a), 2)).join(' ')).not.toContain('Folded')
  })

  it('isn’t said for a link that edits, or for one that was closed', async () => {
    const { a } = await opened()
    await a.service.network({ do: 'link', node: TRIP, to: 'link-edit', keep: [] })
    expect(await detailsOf(a)).not.toHaveProperty('linkBehind')
    await a.service.network({ do: 'link', node: TRIP, to: 'people', keep: [] })
    expect(await detailsOf(a)).not.toHaveProperty('linkBehind')
  })

  it('reads the node again for a write in it, and for no other', async () => {
    const { a, notes } = await opened()
    await live(a).idle()
    const made = notes.made
    const nothing = { lists: [], places: [], tags: [], tagNames: [], fields: [], refs: [], queries: [], results: [], related: [], globals: [] }
    const named = (id: string): ChangeSet => ({ seq: 1, from: [], ...nothing, blocks: [id] })
    a.indexChanged(named(NOTES))
    await new Promise((resolve) => setTimeout(resolve, 120))
    expect(notes.made).toBe(made)
    a.indexChanged(named(FERRY))
    await until('the node is read', () => notes.made === made + 1)
  })
})

describe('a release the owner asked for', () => {
  it('is refused while their instance is away, and isn’t made later unasked', async () => {
    const { a } = await opened()
    await typesInMaps(a, 'Folded ')
    scene.reach = () => false
    expect(await release(a)).toEqual({ ok: false, reason: 'own-instance-away' })
    scene.reach = () => true
    a.offline()
    a.online()
    await until('the line is back', () => live(a).caughtUp)
    await live(a).idle()
    expect(numberOf(await read(live(a)))).toBe(1)
  })

  it('says it is too long, and leaves the last one open', async () => {
    const { a } = await opened()
    await scene.server.restart({ registration: 'open', maxRequestBytes: 16_500 })
    await typesInMaps(a, 'Folded ')
    a.indexChanged()
    expect(await release(a)).toMatchObject({ ok: true })
    const details = await detailsOf(a)
    expect(details.linkWaits).toBe('too-long')
    await standsAt(a, { fresh: 0, changed: 1, gone: 0 })
    expect(numberOf(await read(live(a)))).toBe(1)
  })

  it('is for the owner of a link that views', async () => {
    const { a } = await opened()
    await a.service.network({ do: 'link', node: TRIP, to: 'link-edit', keep: [] })
    expect(await release(a)).toEqual({ ok: false, reason: 'failed' })
  })
})

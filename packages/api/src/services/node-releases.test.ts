// Release records on the instance (docs/formats/instance-api.md, A release): which record
// may replace which, what a write stores of one, and how the two reads answer. Ana, Bea and
// the shared node `bookshops` hold names, and the clock shows `AT`.

import { signHandleRelease } from '@aleph/identity'
import type { InstanceLimits } from '@aleph/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { blockOf, claimNames, claimOf, newInstance, nodeReleaseOf, tombstoneOf } from '../test-support/documents.js'
import { AT, day, DOMAIN, MINUTE, stamp } from '../test-support/instance.js'
import { ana, anaDesktop, anaLaptop, beaLaptop, beasGrant, bookshops, removalOf } from '../test-support/parties.js'
import { bytesOf } from './documents.js'

let { signers, names, blocks, store } = newInstance()

function start(limits: Partial<InstanceLimits> = {}): void {
  const made = newInstance()
  claimNames(made)
  ;({ signers, names, blocks, store } = newInstance(limits, made.store))
}

const write = (body: unknown) => blocks.write(body, AT)
const release = (...releases: unknown[]) => write({ releases })
const stored = (result: string) => ({ ok: true, value: { published: [], unpublished: [], released: [result] } })
const refused = (code: string) => ({ ok: false, error: { code, item: { list: 'releases', index: 0 } } })
const served = (signed: unknown) => ({ ok: true, value: bytesOf(signed) })
const readBack = (id = 'node') => blocks.readRelease(ana.key, id)

beforeEach(async () => {
  start()
  await write({ publish: [blockOf('node', { at: day(12) })] })
})

describe('a release record that arrives', () => {
  const first = nodeReleaseOf('node')

  it('for a published node with none, is stored and served as it was signed', async () => {
    expect(await release(first)).toEqual(stored('stored'))
    expect(readBack()).toEqual(served(first))
  })

  it('goes in one write with the node it is of', async () => {
    const signed = nodeReleaseOf('other')
    expect(await write({ publish: [blockOf('other')], releases: [signed] })).toEqual({
      ok: true,
      value: { published: ['stored'], unpublished: [], released: ['stored'] },
    })
    expect(readBack('other')).toEqual(served(signed))
  })

  it('over an earlier one with a lower number, takes its place', async () => {
    await release(first)
    const second = nodeReleaseOf('node', { number: 2, at: day(14), announcedAt: day(12) })
    expect(await release(second)).toEqual(stored('stored'))
    expect(readBack()).toEqual(served(second))
  })

  it.each([1, 2])('later, numbered %d where release 2 is held, is a `conflict`', async (number) => {
    const held = nodeReleaseOf('node', { number: 2 })
    await release(held)
    expect(await release(nodeReleaseOf('node', { number, at: day(14) }))).toEqual(refused('conflict'))
    expect(readBack()).toEqual(served(held))
  })

  it.each([null, day(11)])('later, and forgetting the last announcement (%j), is a `conflict`', async (announcedAt) => {
    await release(first)
    expect(await release(nodeReleaseOf('node', { number: 2, at: day(14), announcedAt }))).toEqual(refused('conflict'))
  })

  it('earlier than the one held, is `stale`, whatever its number', async () => {
    await release(nodeReleaseOf('node', { at: day(14) }))
    expect(await release(nodeReleaseOf('node', { number: 9, at: day(13) }))).toEqual(refused('stale'))
  })

  it('at the time of the one held and saying otherwise, is a `conflict`', async () => {
    await release(first)
    expect(await release(nodeReleaseOf('node', { announcedAt: null }))).toEqual(refused('conflict'))
  })

  it('the same, is `unchanged` from the same computer and `resigned` from another', async () => {
    await release(first)
    expect(await release(first)).toEqual(stored('unchanged'))
    const again = nodeReleaseOf('node', { by: anaLaptop })
    expect(await release(again)).toEqual(stored('resigned'))
    expect(readBack()).toEqual(served(again))
  })

  it('for a node the instance has never held, is `not-found`', async () => {
    expect(await release(nodeReleaseOf('never'))).toEqual(refused('not-found'))
  })

  it('before the node’s own block, with none held, is an old one and `stale`', async () => {
    expect(await release(nodeReleaseOf('node', { at: day(11) }))).toEqual(refused('stale'))
  })

  it('of a shared node, passes with its grant', async () => {
    const signing = { author: bookshops, by: beaLaptop, grant: beasGrant }
    const signed = nodeReleaseOf('shelf', signing)
    expect(await write({ publish: [blockOf('shelf', signing)], releases: [signed] })).toMatchObject({ ok: true })
    expect(blocks.readRelease(bookshops.key, 'shelf')).toEqual(served(signed))
  })

  it('more than five minutes ahead of the clock, is `ahead-of-clock`', async () => {
    expect(await release(nodeReleaseOf('node', { at: AT + 6 * MINUTE }))).toEqual(refused('ahead-of-clock'))
  })

  it('refused, leaves nothing of its write behind', async () => {
    expect(await write({ publish: [blockOf('extra')], releases: [nodeReleaseOf('never')] })).toEqual(refused('not-found'))
    expect(blocks.read(ana.key, 'extra')).toMatchObject({ ok: false, error: { code: 'not-found' } })
  })

  it('twice for one node in a write, makes it `malformed`, as an empty list does', async () => {
    expect(await release(first, nodeReleaseOf('node', { number: 2, at: day(14) }))).toEqual({ ok: false, error: { code: 'malformed' } })
    expect(await release()).toEqual({ ok: false, error: { code: 'malformed' } })
  })

  it('counts toward its author’s bytes', async () => {
    const before = store.countHeld(ana.key).bytes
    await release(first)
    expect(store.countHeld(ana.key).bytes).toBe(before + bytesOf(first).byteLength)
  })
})

describe('a node that stops being published', () => {
  it('**loses its record, and an old record can’t bring it back, before or after the node is published again**', async () => {
    const third = nodeReleaseOf('node', { number: 3, at: day(13) })
    await release(third)
    await write({ unpublish: [tombstoneOf('node', { at: day(14) })] })
    expect(readBack()).toMatchObject({ ok: false, error: { code: 'unpublished' } })
    expect(blocks.listReleases(ana.key, {})).toEqual({ ok: true, value: { releases: [] } })
    expect(await release(third)).toEqual(refused('stale'))

    await write({ publish: [blockOf('node', { at: day(15) })] })
    expect(await release(third)).toEqual(refused('stale'))
    expect(await release(nodeReleaseOf('node', { at: day(15) }))).toEqual(stored('stored'))
  })

  it('in the write that also releases it, refuses the write', async () => {
    expect(await write({ unpublish: [tombstoneOf('node', { at: day(14) })], releases: [nodeReleaseOf('node', { at: day(14) })] })).toEqual(refused('stale'))
    expect(blocks.read(ana.key, 'node')).toMatchObject({ ok: true })
  })

  it('goes with its record when its author leaves', async () => {
    await release(nodeReleaseOf('node'))
    names.leave(ana.key, signHandleRelease({ domain: DOMAIN, author: ana.key, releasedAt: day(20) }, anaDesktop.seed, anaDesktop.proof), AT)
    expect(blocks.listReleases(ana.key, {})).toMatchObject({ ok: false, error: { code: 'released' } })
    names.claim('ana', claimOf('ana', { at: day(21) }), AT)
    expect(blocks.listReleases(ana.key, {})).toEqual({ ok: true, value: { releases: [] } })
  })
})

describe('the list of an author’s releases', () => {
  it('goes by id, a page at a time, and says what each record says', async () => {
    await write({ publish: [blockOf('a'), blockOf('b')], releases: [nodeReleaseOf('a'), nodeReleaseOf('b', { number: 4, announcedAt: null })] })
    const page = blocks.listReleases(ana.key, { limit: '1' })
    expect(page).toMatchObject({
      ok: true,
      value: { releases: [{ id: 'a', number: 1, announced_at: stamp(12), released_at: stamp(12), device: anaDesktop.key }], more: 'a' },
    })
    const rest = blocks.listReleases(ana.key, { after: 'a' })
    expect(rest).toMatchObject({ ok: true, value: { releases: [{ id: 'b', number: 4 }] } })
    expect(rest.ok && rest.value.releases.some((one) => 'announced_at' in one)).toBe(false)
    expect(rest.ok && 'more' in rest.value).toBe(false)
  })

  it('marks a record a removed computer signed `withheld`, which the read refuses with the removal', async () => {
    await release(nodeReleaseOf('node', { by: anaLaptop }))
    const removal = removalOf(anaLaptop, day(13))
    signers.storeRemoval({ person: ana.key, device: anaLaptop.key }, removal, AT)
    expect(blocks.listReleases(ana.key, {})).toMatchObject({ ok: true, value: { releases: [{ id: 'node', withheld: true }] } })
    expect(readBack()).toEqual({ ok: false, error: { code: 'withheld', removal } })
    expect(await release(nodeReleaseOf('node'))).toEqual(stored('resigned'))
    expect(readBack()).toMatchObject({ ok: true })
  })
})

// The operator's takedowns (docs/plans/takedown.md): what stops being served, what is refused
// until the node is let back, and what its author can still do. Ana's "node" holds "row", which
// holds "leaf", and "other" is a second public node of theirs that holds "row" too.

import { signHandleRelease } from '@aleph/identity'
import { beforeEach, describe, expect, it } from 'vitest'
import { blockOf, claimNames, claimOf, newInstance, nodeReleaseOf, tombstoneOf } from '../test-support/documents.js'
import { AT, day, DOMAIN, stamp } from '../test-support/instance.js'
import { ana, anaDesktop, anaLaptop, removalOf } from '../test-support/parties.js'
import { bytesOf, documentIn } from './documents.js'

const WHY = { reason: 'It lists where people live.', note: 'Told of it by mail.' }
const TAKEDOWN = { node: 'node', taken_down_at: '2026-12-24T12:00:00Z', reason: WHY.reason }
const REFUSED = { ok: false, error: { code: 'taken-down', takedown: TAKEDOWN } }
const leaf = blockOf('leaf')

let on = newInstance()
const at = (id: string) => ({ author: ana.key, id })
const write = (body: unknown) => on.blocks.write(body, AT)
const down = (id = 'node', when = AT) => on.takedowns.takeDown(at(id), WHY, when)
const inTree = (id: string) => {
  const found = on.tree.tree(ana.key, id)
  return found.ok ? found.value.documents.map((document) => (documentIn(document) as typeof leaf).block.id) : found.error.code
}

beforeEach(async () => {
  on = newInstance()
  claimNames(on)
  await write({
    publish: [blockOf('node', { children: ['row'] }), blockOf('row', { children: ['leaf'] }), leaf, blockOf('other', { children: ['row'] })],
    releases: [nodeReleaseOf('node'), nodeReleaseOf('other')],
  })
})

describe('a node taken down', () => {
  it('is refused with every node under it, each naming the takedown and never the note', () => {
    expect(down()).toEqual({ ok: true, value: { nodes: 3 } })
    for (const id of ['node', 'row', 'leaf']) expect(on.blocks.read(ana.key, id)).toEqual(REFUSED)
    expect(on.tree.tree(ana.key, 'node')).toEqual(REFUSED)
    expect(on.blocks.readRelease(ana.key, 'node')).toEqual(REFUSED)
    expect(on.takedowns.list(ana.key)).toEqual({ ok: true, value: { takedowns: [TAKEDOWN] } })
  })

  it('leaves the other node that holds its row, without the row and without a link to it', () => {
    down()
    expect(inTree('other')).toEqual(['other'])
    expect([...on.tree.publishedAmong(ana.key, ['node', 'row', 'other']).keys()]).toEqual(['other'])
  })

  it('stays in its author’s list, marked, and out of the list of releases', () => {
    down()
    const listed = on.blocks.list(ana.key, {})
    expect(listed.ok && listed.value.blocks.map(({ id, taken_down }) => [id, taken_down])).toEqual([
      ['leaf', 'node'],
      ['node', 'node'],
      ['other', undefined],
      ['row', 'node'],
    ])
    const releases = on.blocks.listReleases(ana.key, {})
    expect(releases.ok && releases.value.releases.map(({ id }) => id)).toEqual(['other'])
  })

  it('takes no later version, no other computer’s signature and no release, of it or of a node under it', async () => {
    down()
    const refused = (list: string) => ({ ok: false, error: { ...REFUSED.error, item: { list, index: 0 } } })
    expect(await write({ publish: [blockOf('node', { at: day(14) })] })).toEqual(refused('publish'))
    expect(await write({ publish: [blockOf('leaf', { at: day(14) })] })).toEqual(refused('publish'))
    expect(await write({ publish: [blockOf('leaf', { by: anaLaptop })] })).toEqual(refused('publish'))
    expect(await write({ releases: [nodeReleaseOf('node', { number: 2, at: day(14) })] })).toEqual(refused('releases'))
    expect(await write({ publish: [blockOf('other', { at: day(14) })] })).toMatchObject({ ok: true })
  })

  it('is refused to a write that was being judged as the order came', async () => {
    const writing = write({ publish: [blockOf('node', { at: day(14) })] })
    down()
    expect(await writing).toMatchObject({ ok: false, error: { code: 'taken-down' } })
  })

  it('covers a row its versions name and the instance never held', async () => {
    await write({ publish: [blockOf('leaf', { at: day(13), children: ['later'] })] })
    down()
    expect(await write({ publish: [blockOf('later')] })).toMatchObject({ ok: false, error: { code: 'taken-down' } })
  })

  it('can’t be taken down where the instance never held one', () => {
    expect(down('nowhere')).toEqual({ ok: false, error: { code: 'not-found' } })
    expect(on.takedowns.all()).toEqual([])
  })
})

describe('let back', () => {
  it('is served as it was signed, with what is under it and its release, and takes a later version', async () => {
    down()
    expect(on.takedowns.letBack(at('node'))).toEqual({ ok: true, value: null })
    expect(on.blocks.read(ana.key, 'leaf')).toEqual({ ok: true, value: bytesOf(leaf) })
    expect(inTree('node')).toEqual(['node', 'row', 'leaf'])
    expect(on.blocks.readRelease(ana.key, 'node')).toMatchObject({ ok: true })
    expect(await write({ publish: [blockOf('node', { at: day(14) })] })).toMatchObject({ ok: true })
  })

  it('leaves down what another takedown covers, which its refusal then names', () => {
    down()
    down('other', AT + 1000)
    on.takedowns.letBack(at('node'))
    expect(on.blocks.read(ana.key, 'node')).toMatchObject({ ok: true })
    expect(on.blocks.read(ana.key, 'row')).toMatchObject({ ok: false, error: { takedown: { node: 'other' } } })
  })

  it('is refused for a node that is down with another', () => {
    down()
    expect(on.takedowns.letBack(at('row'))).toEqual({ ok: false, error: { code: 'not-found' } })
  })
})

describe('the author of a node taken down', () => {
  it('can still unpublish it, and it stays unpublished once the node is let back', async () => {
    down()
    expect(await write({ unpublish: [tombstoneOf('node', { at: day(14) })] })).toMatchObject({ ok: true, value: { unpublished: ['unpublished'] } })
    expect(on.blocks.read(ana.key, 'node')).toEqual(REFUSED)
    on.takedowns.letBack(at('node'))
    expect(on.blocks.read(ana.key, 'node')).toMatchObject({ ok: false, error: { code: 'unpublished' } })
  })

  it('finds it down still after leaving and coming back', async () => {
    down()
    on.names.leave(ana.key, signHandleRelease({ domain: DOMAIN, author: ana.key, releasedAt: day(20) }, anaDesktop.seed, anaDesktop.proof), AT)
    on.names.claim('ana', claimOf('ana', { at: day(21) }), AT)
    expect(await write({ publish: [blockOf('node', { at: day(22) })] })).toMatchObject({ ok: false, error: { code: 'taken-down' } })
  })

  it('whose computer was removed meanwhile finds it withheld once it is let back', () => {
    down()
    on.signers.storeRemoval({ person: ana.key, device: anaDesktop.key }, removalOf(anaDesktop, day(13)), AT)
    expect(on.blocks.read(ana.key, 'node')).toEqual(REFUSED)
    on.takedowns.letBack(at('node'))
    expect(on.blocks.read(ana.key, 'node')).toMatchObject({ ok: false, error: { code: 'withheld' } })
  })

  it('takes the new reason of a second takedown, which covers what is under the node by then', async () => {
    await write({ publish: [blockOf('node', { at: day(13), children: [] })] })
    down()
    expect(on.blocks.read(ana.key, 'row')).toMatchObject({ ok: true })
    on.takedowns.takeDown(at('node'), { reason: 'Another reason.', note: null }, AT + 1000)
    expect(on.takedowns.all()).toEqual([
      { author: ana.key, node: 'node', takenDownAt: stamp(24).replace('10:00:00', '12:00:01'), reason: 'Another reason.', note: null },
    ])
  })
})

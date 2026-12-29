// Another person's node answers the app's own reads (docs/plans/network-2-links.md, section 8).

import { describe, expect, it, vi } from 'vitest'
import { PROPERTIES_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { DEPTH_MOST, remoteNamedId, remotePartId, remoteRowId, type PublishedBlock, type SignedBlock } from '@aleph/shared'
import { getBlockBreadcrumbs } from '../services/breadcrumbs.js'
import { getBlockProperties } from '../services/block-properties.js'
import { getBlock } from '../services/block-reads.js'
import { getChildren } from '../services/child-rows.js'
import { nodeIndex, type NodeCopy } from './node-index.js'

const ANA = 'a'.repeat(64)
const reference = { domain: 'pub.example', author: ANA, id: 'walks' }
const STAMP = '2026-12-24T10:00:00Z'
const at = (id: string) => remoteRowId({ ...reference, id })

function signed(block: Partial<PublishedBlock> & { id: string }): [string, SignedBlock] {
  const body: PublishedBlock = { v: 1, author: ANA, content: block.id, created_at: STAMP, updated_at: STAMP, published_at: STAMP, ...block }
  return [body.id, { block: body, sig: 'f'.repeat(128), signer: { device: 'd'.repeat(64), statement: {} as SignedBlock['signer']['statement'] } }]
}

const copy = (blocks: Array<[string, SignedBlock]>, rest: Partial<NodeCopy> = {}): NodeCopy => ({
  blocks: new Map(blocks),
  unshown: new Map(),
  ends: new Map(),
  ...rest,
})

const WALKS = [
  signed({
    id: 'walks',
    content: 'Walks to take',
    children: ['coast', 'hill'],
    tags: ['long walk'],
    properties: [
      { name: 'From', values: [{ type: 'date', raw: '<2026-11-26 Thu>' }] },
      { name: 'Ready', values: [{ type: 'boolean', raw: 'true' }] },
      { name: 'First', values: [{ type: 'free', raw: 'The coast path', refBlockId: 'coast' }] },
    ],
  }),
  signed({ id: 'coast', content: 'The coast path :nope:', children: ['tide'], task: 'todo' }),
  signed({ id: 'tide', content: '* Check the tide\n:PROPERTIES:\n:ID: x\n:END:', note: ':PROPERTIES:' }),
  signed({ id: 'hill', content: 'After [[id:coast][the coast]]', children: ['walks'] }),
]

describe('nodeIndex', () => {
  it('gives the node its rows and tags by the reads the app draws from, under Network', () => {
    const ctx = nodeIndex(reference, copy(WALKS))
    const [top] = getChildren(ctx, SHARED_BLOCK_ID)
    expect(top).toMatchObject({ block: { id: at('walks'), content: 'Walks to take' }, tags: ['long_walk'] })
    expect(getChildren(ctx, at('walks')).map((r) => [r.block.id, r.block.content, r.block.task ?? null])).toEqual([
      [at('coast'), 'The coast path :nope:', 'todo'],
      [at('hill'), `After [[id:${at('coast')}][the coast]]`, null],
    ])
    expect(getBlockBreadcrumbs(ctx, at('tide'))).toMatchObject({ ancestors: [SHARED_BLOCK_ID, at('walks'), at('coast')] })
  })

  it('reads none of the author’s words as a heading, a drawer or a tag, and puts a row met twice in both places', () => {
    const ctx = nodeIndex(reference, copy(WALKS))
    expect(getChildren(ctx, at('coast')).map((r) => [r.block.content, r.tags])).toEqual([['* Check the tide :PROPERTIES: :ID: x :END:', []]])
    expect(getChildren(ctx, at('hill')).map((r) => r.block.id)).toEqual([at('walks')])
  })

  it('gives its properties their types, each defined in the index alone', () => {
    const ctx = nodeIndex(reference, copy(WALKS))
    const read = getBlockProperties(ctx, at('walks'))
    expect(read.map((p) => [p.key, p.propertyType, p.propertyId])).toEqual([
      ['From', 'date', remoteNamedId(reference, 'property', 'date:From')],
      ['Ready', 'boolean', remoteNamedId(reference, 'property', 'boolean:Ready')],
      ['First', 'free', remoteNamedId(reference, 'property', 'free:First')],
    ])
    expect(getChildren(ctx, PROPERTIES_BLOCK_ID).map((r) => r.block.content)).toEqual(['From', 'Ready', 'First'])
    expect(read[2]?.values[0]?.refBlockId).toBe(at('coast'))
  })

  it('names each value after its place among its row’s, the same in a newer copy, and leaves a value that is a node of theirs its own id', () => {
    const ids = () => getBlockProperties(nodeIndex(reference, copy(WALKS)), at('walks')).map((p) => p.values.map((v) => v.refBlockId))
    expect(ids()).toEqual([[remotePartId(at('walks'), 0)], [remotePartId(at('walks'), 1)], [at('coast')]])
    expect(getBlock(nodeIndex(reference, copy(WALKS)), remotePartId(at('walks'), 1)).content).toBe('true')
  })

  it('reads the same when it is made again later: nothing in it carries the time it was made', () => {
    const read = () => {
      const ctx = nodeIndex(reference, copy(WALKS))
      return ['blocks', 'placements'].map((table) =>
        ctx.db.prepare(`SELECT * FROM ${table} WHERE ${table === 'blocks' ? 'id' : 'block_id'} LIKE 'remote:%' ORDER BY id`).all(),
      )
    }
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const first = read()
      vi.setSystemTime(Date.now() + 60_000)
      expect(read()).toEqual(first)
    } finally {
      vi.useRealTimers()
    }
  })

  it('draws a quote as one, and shows a search and a code block as their words', () => {
    const kinds = ['quote', 'search', 'code'].map((kind) => signed({ id: kind, kind }))
    const ctx = nodeIndex(reference, copy([signed({ id: 'walks', children: ['quote', 'search', 'code'] }), ...kinds]))
    expect(getChildren(ctx, at('walks')).map((r) => [r.block.content, r.block.kind])).toEqual([
      ['quote', 'quote'],
      ['search', null],
      ['code', null],
    ])
  })

  it('keeps each row’s place in the index of a newer copy', () => {
    const places = () => getChildren(nodeIndex(reference, copy(WALKS)), at('walks')).map((r) => r.placement.id)
    expect(places()).toEqual(places())
  })

  it('says what is missing: a block that can’t be shown, in its place, and the end of a list', () => {
    const [walks, , , hill] = WALKS as [[string, SignedBlock], unknown, unknown, [string, SignedBlock]]
    const ctx = nodeIndex(reference, copy([walks, hill], { unshown: new Map([['coast', 'Too large.']]), ends: new Map([['walks', 'The rest is elsewhere.']]) }))
    expect(getChildren(ctx, at('walks')).map((r) => r.block.content)).toEqual([
      'Too large.',
      'After [[https://pub.example/@' + ANA + '/coast][the coast]]',
      'The rest is elsewhere.',
    ])
  })

  it(`shows ${String(DEPTH_MOST)} levels, and says so where the rows go deeper`, () => {
    const name = (level: number) => (level === 0 ? 'walks' : `level ${String(level)}`)
    const chain = Array.from({ length: DEPTH_MOST + 3 }, (_, level) => signed({ id: name(level), children: [name(level + 1)] }))
    const ctx = nodeIndex(reference, copy(chain))
    expect(getChildren(ctx, at(name(DEPTH_MOST - 1))).map((r) => r.block.content)).toEqual([name(DEPTH_MOST)])
    expect(getChildren(ctx, at(name(DEPTH_MOST))).map((r) => r.block.content)).toEqual([
      'Aleph shows 50 levels of a published node. Open the link for the rest.',
    ])
  })
})

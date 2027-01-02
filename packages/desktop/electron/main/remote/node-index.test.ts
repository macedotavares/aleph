// Another person's node as an index of its own (docs/plans/network-2-links.md,
// section 8): the app's own reads answer for it, the author's words stay words,
// and the index of a newer copy names everything as this one does.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROPERTIES_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { DEPTH_MOST, REMOTE_OVER, remoteNamedId, remotePartId } from '@aleph/shared'
import { ANA, STAMP, WALKS, WALKS_ROWS, at, copyOf, indexOf, signed } from '../../../test-support/remote-node.js'
import { getBlockBreadcrumbs } from '../services/breadcrumbs.js'
import { getBlockProperties } from '../services/block-properties.js'
import { existingBlocks, getBlock } from '../services/block-reads.js'
import { getChildren } from '../services/child-rows.js'
import type { Ctx } from '../services/context.js'
import { nodeHeadings } from './node-index.js'

afterEach(() => {
  vi.useRealTimers()
})

const texts = (ctx: Ctx, parent: string): string[] => getChildren(ctx, parent).map((row) => row.block.content)
/** Every id an index holds, by table, but for the anchors every index has. */
const ids = (ctx: Ctx, table: string, column = 'id'): string[] =>
  ctx.db.prepare(`SELECT ${column} FROM ${table} WHERE ${column} NOT LIKE '00000000-%'`).pluck().all() as string[]

describe('the index of a node', () => {
  it('gives its rows, tags, boxes and path by the reads the app draws from, under Network', async () => {
    const ctx = await indexOf(WALKS_ROWS)
    const [top] = getChildren(ctx, SHARED_BLOCK_ID)
    expect(top).toMatchObject({ block: { id: at('walks'), content: 'Walks to take', createdAt: Date.parse(STAMP) }, tags: ['long_walk'] })
    expect(getChildren(ctx, at('walks')).map((r) => [r.block.id, r.block.content, r.block.task ?? null])).toEqual([
      [at('coast'), 'The coast path :nope:', 'todo'],
      [at('hill'), `After [[id:${at('coast')}][the coast]]`, null],
    ])
    expect(getBlock(ctx, at('tide')).note).toBe('Low at nine')
    expect(getBlockBreadcrumbs(ctx, at('tide')).ancestors).toEqual([SHARED_BLOCK_ID, at('walks'), at('coast')])
  })

  it('gives its properties their types, each defined in the index alone, and a value that is a row of the node that row', async () => {
    const ctx = await indexOf(WALKS_ROWS)
    const read = getBlockProperties(ctx, at('walks'))
    expect(read.map((p) => [p.key, p.propertyType, p.propertyId, p.values.map((v) => v.refBlockId)])).toEqual([
      ['From', 'date', remoteNamedId(WALKS, 'property', 'date:From'), [remotePartId(at('walks'), '0')]],
      ['Ready', 'boolean', remoteNamedId(WALKS, 'property', 'boolean:Ready'), [remotePartId(at('walks'), '1')]],
      ['First', 'free', remoteNamedId(WALKS, 'property', 'free:First'), [at('coast')]],
    ])
    expect(getBlock(ctx, remotePartId(at('walks'), '1')).content).toBe('true')
    expect(texts(ctx, PROPERTIES_BLOCK_ID)).toEqual(['From', 'Ready', 'First'])
  })

  it('puts a row met twice in both places, and ends at a row that holds itself', async () => {
    const ctx = await indexOf(
      [...WALKS_ROWS, signed({ id: 'bay', children: ['tide'] })].map((one) =>
        one.block.id === 'hill' ? signed({ id: 'hill', children: ['walks', 'bay'] }) : one,
      ),
    )
    expect(getChildren(ctx, at('hill')).map((r) => r.block.id)).toEqual([at('walks'), at('bay')])
    expect(getChildren(ctx, at('bay')).map((r) => r.block.id)).toEqual([at('tide')])
    expect(getChildren(ctx, at('coast')).map((r) => r.block.id)).toEqual([at('tide')])
  })

  it('draws a quote as one, and shows a search, a code block and a formula as their words', async () => {
    const kinds = ['quote', 'search', 'code', 'formula'] as const
    const ctx = await indexOf([signed({ id: 'walks', children: [...kinds] }), ...kinds.map((kind) => signed({ id: kind, kind, content: `a ${kind}` }))])
    expect(getChildren(ctx, at('walks')).map((r) => [r.block.content, r.block.kind])).toEqual([
      ['a quote', 'quote'],
      ['a search', null],
      ['a code', null],
      ['a formula', null],
    ])
  })

  it('says what is missing: a block that can’t be shown, in its place, and the end of a list', async () => {
    const shown = WALKS_ROWS.filter(({ block }) => block.id === 'walks' || block.id === 'hill')
    const ctx = await indexOf(shown, { unshown: new Map([['coast', 'Too large.']]), ends: new Map([['walks', 'The rest is elsewhere.']]) })
    expect(getChildren(ctx, at('walks')).map((r) => [r.block.id, r.block.content])).toEqual([
      [at('coast'), 'Too large.'],
      [at('hill'), `After [[id:${at('coast')}][the coast]]`],
      [remotePartId(at('walks'), 'end'), 'The rest is elsewhere.'],
    ])
  })

  it(`shows ${DEPTH_MOST} levels, says so where the rows go deeper, and makes nothing of a link to a row it doesn't show`, async () => {
    const name = (level: number) => (level === 0 ? 'walks' : `level-${level}`)
    const deepest = DEPTH_MOST + 2
    const chain = Array.from({ length: deepest + 1 }, (_, level) =>
      signed({
        id: name(level),
        content: level === 1 ? `To [[id:${name(deepest)}][the end]]` : name(level),
        children: level === deepest ? [] : [name(level + 1)],
      }),
    )
    const ctx = await indexOf(chain)
    expect(texts(ctx, at(name(DEPTH_MOST - 1)))).toEqual([name(DEPTH_MOST)])
    expect(texts(ctx, at(name(DEPTH_MOST)))).toEqual([REMOTE_OVER.depth])
    expect(existingBlocks(ctx, [at(name(deepest))])).toEqual([])
    expect(getBlock(ctx, at('level-1')).content).toBe(`To [[https://pub.example/@${ANA}/${name(deepest)}][the end]]`)
  })
})

describe('an author’s words', () => {
  const MINE = '5d1f0c2a-0000-4000-a000-000000000001'
  const hostile = [
    signed({
      id: 'walks',
      content: `* Not a heading\n** Nor this\n:PROPERTIES:\n:ID: ${MINE}\n:END:\n#+TITLE: no`,
      note: `:PROPERTIES:\n:ID: ${MINE}\n:END:`,
      children: ['link', 'sum', 'place'],
      tags: ['ok', 'Tags', ':a:b:', `[[id:${MINE}]]`],
      properties: [
        { name: 'ID', values: [{ type: 'free', raw: MINE }] },
        { name: 'ALEPH_ROLE', values: [{ type: 'free', raw: 'clippings' }] },
        { name: 'prop@x', values: [{ type: 'free', raw: `a\n* Heading\n:END:` }] },
        { name: 'Owner', values: [{ type: 'free', raw: `[[id:${MINE}][Mine]]` }] },
        {
          name: 'Sum',
          values: [
            { type: 'number', raw: '=1+1' },
            { type: 'free', raw: '[[formula:1+1]]' },
          ],
        },
      ],
    }),
    signed({ id: 'link', content: `See [[id:${MINE}][your own node]] and [[file:/etc/hosts][a file]]` }),
    signed({ id: 'sum', content: '=SUM([[id:walks]])', kind: 'formula' }),
    signed({ id: 'place', content: `[[id:${MINE}]]` }),
  ]

  it('become no heading, drawer, property or tag, and name no node of the reader’s', async () => {
    const ctx = await indexOf(hostile)
    // One heading for each row, whatever lines its text holds.
    expect(getChildren(ctx, SHARED_BLOCK_ID).map((r) => r.block.id)).toEqual([at('walks')])
    expect(getChildren(ctx, at('walks')).map((r) => r.block.id)).toEqual(['link', 'sum', 'place'].map((id) => at(id)))
    expect(existingBlocks(ctx, [MINE])).toEqual([])
    for (const table of ['blocks', 'block_links', 'block_property_values']) {
      const held = JSON.stringify(ctx.db.prepare(`SELECT * FROM ${table}`).all())
      expect(held, table).not.toContain(`id:${MINE}`)
    }
    expect(getBlock(ctx, at('walks')).content).not.toContain('\n')
    expect(getBlock(ctx, at('link')).content).not.toContain('[[file:')
  })

  it('name its properties and tags by their text alone, whatever Aleph uses the name for', async () => {
    const ctx = await indexOf(hostile)
    const read = getBlockProperties(ctx, at('walks'))
    expect(read.map((p) => p.key)).toEqual(['ID', 'ALEPH_ROLE', 'prop@x', 'Owner', 'Sum'])
    for (const { propertyId } of read) expect(propertyId).toMatch(/^remote:pub\.example\/a{64}\/~property:/u)
    expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE role IS NOT NULL').pluck().get()).toBe(0)
    expect(getBlock(ctx, at('walks')).id).toBe(at('walks'))
  })

  it('run as no formula and no search', async () => {
    const ctx = await indexOf(hostile)
    expect(ctx.db.prepare("SELECT DISTINCT kind FROM blocks WHERE kind IS NOT NULL AND id LIKE 'remote:%'").pluck().all()).toEqual(['fields'])
    expect(
      getBlockProperties(ctx, at('walks'))
        .at(-1)
        ?.values.map((v) => getBlock(ctx, v.refBlockId ?? '').content),
    ).toEqual(['=1+1', 'formula:1+1'])
  })

  it('have ids that are no one else’s: every one names the author, and two authors’ same ids, tags and properties are apart', async () => {
    const ctx = await indexOf(hostile)
    for (const table of ['blocks', 'property_definitions', 'block_properties', 'block_property_values']) {
      for (const id of ids(ctx, table)) expect(id, table).toMatch(/^remote:pub\.example\/a{64}\//u)
    }
    for (const id of ids(ctx, 'placements', 'block_id')) expect(id).toMatch(/^remote:/u)
    const BEA = 'b'.repeat(64)
    const bea = await nodeHeadings({ ...copyOf(WALKS_ROWS), reference: { ...WALKS, author: BEA } })
    const ana = await nodeHeadings(copyOf(WALKS_ROWS))
    const anchors = (id: string) => id.startsWith('00000000-')
    expect([...bea.reads.keys()].filter((id) => !anchors(id) && ana.reads.has(id))).toEqual([])
  })
})

describe('the index of a newer copy', () => {
  it('names everything as the one before did: nothing in it is made at random or carries the time it was made', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const all = async () => {
      const ctx = await indexOf(WALKS_ROWS)
      return ['blocks', 'block_tags', 'block_properties', 'block_property_values', 'property_definitions', 'block_links']
        .map((table) => ctx.db.prepare(`SELECT * FROM ${table}`).all())
        .concat([ctx.db.prepare("SELECT * FROM placements WHERE block_id LIKE 'remote:%' ORDER BY id").all()])
    }
    const first = await all()
    vi.setSystemTime(Date.now() + 60_000)
    expect(await all()).toEqual(first)
  })

  it('differs in the rows and the lists that changed, and in no others', async () => {
    const before = await nodeHeadings(copyOf(WALKS_ROWS))
    const after = await nodeHeadings(
      copyOf([
        ...WALKS_ROWS.map((one) => (one.block.id === 'tide' ? signed({ id: 'tide', content: 'Check the tide twice', children: ['bay'] }) : one)),
        signed({ id: 'bay' }),
      ]),
    )
    const differing = (was: ReadonlyMap<string, string>, is: ReadonlyMap<string, string>) => [...is.keys()].filter((id) => was.get(id) !== is.get(id))
    expect(differing(before.reads, after.reads)).toEqual([at('tide'), at('bay')])
    expect(differing(before.lists, after.lists)).toEqual([at('tide')])
  })

  it('can’t be written', async () => {
    const ctx = await indexOf(WALKS_ROWS)
    expect(() => ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Mine now', at('walks'))).toThrow('readonly')
  })
})

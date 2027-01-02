// The calls about another person's node (docs/plans/network-2-links.md, section
// 8): every channel that isn't listed as one that reads it is refused, each
// that is listed reads it and writes nothing, and a call about several nodes is
// taken apart and put together.

import { beforeAll, describe, expect, it, vi } from 'vitest'
import { remoteNamedId, remotePartId, remotePlaceId, remotePropertiesId } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { WALKS, WALKS_ROWS, at, indexOf } from '../../../test-support/remote-node.js'
import { CHANNELS, READ } from '../services/activity-channels.js'
import type { Ctx } from '../services/context.js'
import { ANSWERED, nodeCall, type Answers, type NodeReads } from './node-calls.js'
import { CHANNEL_NAMES, HANDLERS } from './registry.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

let ctx: Ctx
beforeAll(async () => {
  ctx = await indexOf(WALKS_ROWS)
})

/** What the reader's own index was asked. */
let asked: Array<Record<string, unknown>> = []
const own = (args: Record<string, unknown>): unknown => {
  asked.push(args)
  const list = Object.values(args).find((value) => Array.isArray(value)) as unknown[]
  return list.map((entry) => `own ${JSON.stringify(entry)}`)
}
const answers = (channel: string): Answers => ({ own, from: (from, args) => HANDLERS[channel]?.(from, args) })
/** Reads that answer from Ana's index for every id but those of `missing`, and tell how each was asked. */
const waits: boolean[] = []
const nodes: NodeReads = {
  answer: async (id, ask, read, none) => {
    waits.push(ask.wait)
    return id.includes('missing') ? none() : read(ctx)
  },
  answerNow: (_id, read) => read(ctx),
  together: (ids) =>
    [ids.filter((id) => !id.includes('missing')), ...ids.filter((id) => id.includes('missing')).map((id) => [id])].filter((group) => group.length > 0),
}
const call = async (channel: string, args: Record<string, unknown>, wait = true): Promise<unknown> => {
  asked = []
  waits.length = 0
  const answer = nodeCall(channel, args, () => nodes, answers(channel), wait)
  if (answer === null) throw new Error(`${channel} is the reader's own`)
  return answer
}

const refusal = (channel: string, args: Record<string, unknown>): unknown => {
  try {
    void nodeCall(channel, args, () => nodes, answers(channel), true)
    return null
  } catch (error) {
    return String(error)
  }
}

describe('a call that names another person’s node', () => {
  it('is refused by every channel of the registry that isn’t listed as reading it, however deep the id stands', () => {
    const id = at('coast')
    const places: Array<Record<string, unknown>> = [
      { id },
      { blockIds: ['mine', id] },
      { request: { target: { kind: 'end', parentId: id } } },
      { edit: { ops: [{ kind: 'move', to: { parentId: id } }] } },
      { content: `See [[id:${id}][the coast]]` },
      { held: { [id]: true } },
      { placementId: remotePlaceId(id, at('walks')) },
      { tagId: remoteNamedId(WALKS, 'tag', 'long_walk') },
      { valueId: remotePartId(id, '0') },
    ]
    const refused = CHANNEL_NAMES.filter((channel) => !Object.hasOwn(ANSWERED, channel))
    expect(refused.length).toBeGreaterThan(100)
    for (const channel of refused) for (const args of places) expect(refusal(channel, args), `${channel} ${JSON.stringify(args)}`).toContain('read-only')
    // One added to the registry with no line of its own, or not there at all.
    expect(refusal('a_channel_added_later', { id })).toContain('read-only')
    expect(refusal('toString', { id })).toContain('read-only')
  })

  it('is answered by reads alone: no channel listed writes, and each is in the registry', () => {
    for (const channel of Object.keys(ANSWERED)) {
      expect(HANDLERS[channel], channel).toBeDefined()
      expect(CHANNELS[channel], channel).toBe(READ)
    }
  })

  it('is refused by a read that is about a node of the reader’s and only mentions theirs', () => {
    expect(refusal('link_row_clone_of', { blockId: 'mine', target: at('coast') })).toContain('read-only')
  })

  it('runs as any other call when it names none of theirs, and costs the service nothing', () => {
    const reading = vi.fn(() => nodes)
    expect(nodeCall('get_block', { id: 'mine' }, reading, answers('get_block'), true)).toBeNull()
    expect(nodeCall('update_block', { id: 'mine', content: 'remote: see the office' }, reading, answers('update_block'), true)).toBeNull()
    expect(nodeCall('get_pinned_blocks', undefined, reading, answers('get_pinned_blocks'), true)).toBeNull()
    expect(reading).not.toHaveBeenCalled()
  })
})

describe('the channels listed', () => {
  it('each answer from an index that takes no write', async () => {
    const id = at('walks')
    const rest = {
      target: at('coast'),
      limit: 20,
      offset: 0,
      from: 0,
      count: 10,
      path: 'a.png',
      tag: 'long_walk',
      propertyId: remoteNamedId(WALKS, 'property', 'date:From'),
      ids: [at('hill')],
      placementIds: [],
      withMade: false,
    }
    const entry: Record<string, unknown> = {
      read_children_windows: { parentId: id, at: { index: 0 }, count: 10 },
      read_entries_windows: { list: { kind: 'mentions', blockId: id }, start: 0, count: 10 },
    }
    for (const [channel, how] of Object.entries(ANSWERED)) {
      if (typeof how === 'string') continue
      const about =
        'each' in how
          ? { [how.each]: [entry[channel] ?? id] }
          : {
              [Object.values(how)[0] as string]:
                channel === 'is_clone_placement'
                  ? remotePlaceId(at('coast'), id)
                  : channel.includes('property_') || channel === 'get_options_container'
                    ? rest.propertyId
                    : id,
            }
      const answer = await call(channel, { ...rest, ...about }).catch((error: unknown) => String(error))
      expect(String(answer), channel).not.toMatch(/readonly|no such|TypeError|undefined/iu)
    }
  })

  it('answer a page’s first reads with what the author published', async () => {
    expect(await call('get_children', { parentId: at('walks') })).toMatchObject([{ block: { id: at('coast') } }, { block: { id: at('hill') } }])
    expect(await call('get_children', { parentId: remotePropertiesId(at('walks')) })).toMatchObject([
      { block: { content: 'From' } },
      { block: { content: 'Ready' } },
      { block: { content: 'First' } },
    ])
    expect(await call('get_block_tags', { blockId: at('walks') })).toMatchObject([{ tag: 'long_walk' }])
    expect(await call('get_block_ancestors', { blockId: at('tide') })).toEqual([SHARED_BLOCK_ID, at('walks'), at('coast')])
    // A property's page stands under the node that names it, and a node with nothing to read under Network.
    const from = remoteNamedId(WALKS, 'property', 'date:From')
    expect(await call('get_block_breadcrumbs', { blockId: from })).toMatchObject({
      ancestors: [SHARED_BLOCK_ID, at('walks')],
      ancestorEntries: [{}, { content: 'Walks to take' }],
    })
    expect(await call('get_block_ancestors', { blockId: at('missing') })).toEqual([SHARED_BLOCK_ID])
  })

  it('answer about a node the reader’s graph alone could hold from it, and take their ids as there', async () => {
    await call('get_graph_membership', { ids: [at('walks')] })
    expect(asked).toEqual([{ ids: [at('walks')] }])
    const existing = await nodeCall(
      'existing_blocks',
      { ids: ['b', at('missing'), 'gone', 'a'] },
      () => null,
      { from: () => null, own: () => ['a', 'b'] },
      true,
    )
    expect(existing).toEqual(['b', at('missing'), 'a'])
  })
})

describe('a call about several nodes', () => {
  it('is taken apart and put together in the order asked, a node asked for twice in both places', async () => {
    const reads = ['mine', at('walks'), 'other', at('coast'), at('walks')].map((parentId) => ({ parentId, at: { index: 0 }, count: 10 }))
    const answer = (await call('read_children_windows', { reads, held: [], atVersion: 'abc' })) as Array<string | { rows: Array<{ block: { id: string } }> }>
    expect(answer.map((one) => (typeof one === 'string' ? one.slice(0, 20) : one.rows.map((r) => r.block.id)))).toEqual([
      'own {"parentId":"min',
      [at('coast'), at('hill')],
      'own {"parentId":"oth',
      [at('tide')],
      [at('coast'), at('hill')],
    ])
    // The reader's part is one call, with the version in view and no id of theirs.
    expect(asked).toEqual([{ reads: [reads[0], reads[2]], held: [], atVersion: 'abc' }])
  })

  it('puts a record together, and adds a count up', async () => {
    const both: Answers = { own: () => ({ mine: 1 }), from: answers('get_list_counts').from }
    const record = (await nodeCall('get_list_counts', { ids: ['mine', at('walks')] }, () => nodes, both, true)) as Record<string, unknown>
    expect(Object.keys(record).sort()).toEqual(['mine', at('walks')])
    const count = { own: () => 4, from: answers('count_rows_under').from }
    const theirs = (await nodeCall('count_rows_under', { blockIds: [at('walks')] }, () => nodes, count, true)) as number
    expect(theirs).toBeGreaterThan(1)
    expect(await nodeCall('count_rows_under', { blockIds: ['mine', at('walks')] }, () => nodes, count, true)).toBe(4 + theirs)
  })

  it('waits for no instance when it is also about the reader’s rows, or stands beside a call that is', async () => {
    await call('get_children_of', { parentIds: [at('walks')] })
    expect(waits).toEqual([true])
    await call('get_children_of', { parentIds: ['mine', at('walks')] })
    expect(waits).toEqual([false])
    await call('get_children', { parentId: at('walks') }, false)
    expect(waits).toEqual([false])
  })
})

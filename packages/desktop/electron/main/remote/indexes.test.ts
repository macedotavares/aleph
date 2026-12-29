// Another person's node read by the app's own reads, from the instance to the
// row (docs/plans/network-2-links.md, section 8): which index answers for an
// id, what waits for the instance, what a newer copy tells the windows, and
// what a call may not do. Every name, handle and text is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { FRESH_MS, remotePropertiesId, remoteRowId, type BlockWithPlacement } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startProxiedInstance, type ProxyInstance } from '../../../test-support/proxy-instance.js'
import { BOOKS, LIST, NOTES } from '../../../test-support/reading-list.js'
import { publishAs, publishHostile, readingListRows, type HostileNodes, type RemoteAuthorFixture } from '../../../test-support/remote-author.js'
import { aimedFetch } from '../../../test-support/remote-reading.js'
import type { ScratchInstance } from '../../../test-support/scratch-instance.js'
import { copyOfNode, nodeCall } from '../ipc/node-calls.js'
import { HANDLERS } from '../ipc/registry.js'
import { remoteClientOf } from './client.js'
import type { NodeChange } from './indexes.js'
import { makeRemote, type RemoteService } from './service.js'

let instance: ScratchInstance
let front: ProxyInstance
let ana: RemoteAuthorFixture
let marlow: RemoteAuthorFixture & { nodes: HostileNodes }

beforeAll(async () => {
  ;({ instance, proxy: front } = await startProxiedInstance({ registration: 'open' }))
  ana = await publishAs(instance, { handle: 'ana', name: 'Ana Lima', rows: [readingListRows()] })
  marlow = await publishHostile(instance)
}, 60_000)

afterAll(async () => {
  await front.stop()
  await instance.stop()
})

let dir: string
let clock: number
let heard: NodeChange[]
let yes: Record<string, boolean>
let remote: RemoteService

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aleph-remote-indexes-'))
  clock = Date.parse('2026-12-24T10:00:00Z')
  heard = []
  yes = { [front.domain]: true }
  remote = open()
  front.counts.clear()
})

afterEach(async () => {
  await remote.close()
  rmSync(dir, { recursive: true, force: true })
})

const open = (): RemoteService =>
  makeRemote({
    dir,
    clientOf: remoteClientOf(aimedFetch({})),
    now: () => clock,
    own: () => null,
    yes: {
      all: () => ({ ...yes }),
      allowed: (domain) => yes[domain] === true,
      allow: (domain, on) => {
        yes[domain] = on
      },
    },
    changed: () => {},
    rowsChanged: (change) => heard.push(change),
  })

const at = (id: string, author = ana.author): string => remoteRowId({ domain: front.domain, author, id })
const asked = (): number => [...front.counts.values()].reduce((sum, count) => sum + count, 0)
/** What the reader's own graph answers these calls: it has none of the nodes asked. */
const live = (args: Record<string, unknown>): unknown => {
  const list = Object.values(args).find((value) => Array.isArray(value)) as string[]
  return Object.fromEntries(list.map((id) => [id, `own ${id}`]))
}
const call = async <T>(channel: string, args: Record<string, unknown>): Promise<T> => {
  const from = HANDLERS[channel]
  if (from === undefined) throw new Error(`no ${channel}`)
  const answer = nodeCall(channel, args, remote, { from, live })
  if (answer === null) throw new Error(`${channel} is the reader's own`)
  return (await answer) as T
}
const rowsOf = async (parentId: string): Promise<string[]> => (await call<BlockWithPlacement[]>('get_children', { parentId })).map((r) => r.block.content)

describe('a read of another person’s node', () => {
  it('reads the node once, then answers for it and every row under it with no more requests', async () => {
    expect(await rowsOf(at(LIST))).toHaveLength(BOOKS.length)
    const once = asked()
    expect(once).toBeGreaterThan(0)
    expect(await rowsOf(at(BOOKS[0] ?? ''))).toEqual(['Note 1', 'Note 2', 'Note 3'])
    expect(await call('get_block', { id: at(NOTES[4] ?? '') })).toMatchObject({ content: 'Note 5' })
    expect(asked()).toBe(once)
  })

  it('answers with the properties a node names, and with the list of them, from the node’s index', async () => {
    const [book] = BOOKS
    const [rating] = await call<Array<{ key: string; propertyType: string; propertyId: string; values: Array<{ refBlockId: string }> }>>(
      'get_block_properties',
      {
        blockId: at(book ?? ''),
      },
    )
    expect(await call('get_block', { id: rating?.values[0]?.refBlockId })).toMatchObject({ content: '5' })
    expect(rating).toMatchObject({ key: 'Rating', propertyType: 'number' })
    expect(await rowsOf(remotePropertiesId(at(book ?? '')))).toEqual(['Rating'])
    expect(await call('get_block', { id: rating?.propertyId })).toMatchObject({ content: 'Rating' })
    // Its page stands under the node that names it, no page of the reader's.
    const path = [SHARED_BLOCK_ID, at(book ?? '')]
    expect(await call('get_block_breadcrumbs', { blockId: rating?.propertyId })).toMatchObject({
      ancestors: path,
      ancestorEntries: path.map((blockId) => ({ blockId })),
    })
    expect(await call('get_block_ancestors', { blockId: rating?.propertyId })).toEqual(path)
  })

  it('answers again after the app opened anew, from the copy, for a row, a property and a tag', async () => {
    const [book] = BOOKS
    const [{ propertyId } = { propertyId: '' }] = await call<Array<{ propertyId: string }>>('get_block_properties', { blockId: at(book ?? '') })
    await rowsOf(at(LIST))
    await remote.close()
    remote = open()
    front.counts.clear()
    expect(await call('get_block', { id: at(NOTES[0] ?? '') })).toMatchObject({ content: 'Note 1' })
    await remote.close()
    remote = open()
    expect(await call('get_block', { id: propertyId })).toMatchObject({ content: 'Rating' })
    expect(asked()).toBe(0)
  })

  it('reads a list the first answer left out as its row opens, and says where a list ends early', async () => {
    const wide = await rowsOf(at(marlow.nodes.wide, marlow.author))
    expect(wide).toHaveLength(1_000)
    expect(wide.at(-1)).toBe('Aleph reads 1,000 nodes at a time. Open the link for the rest.')
  })

  it('takes a call about several nodes apart: the reader’s from their own graph, another person’s from its index', async () => {
    const [book = ''] = BOOKS
    await rowsOf(at(LIST))
    expect(await call('get_link_tags', { ids: ['mine', at(book), at('gone')] })).toEqual({
      mine: 'own mine',
      [at(book)]: ['book'],
      [at('gone')]: `own ${at('gone')}`,
    })
    expect(nodeCall('get_link_tags', { ids: ['mine'] }, remote, { from: () => null, live })).toBeNull()
  })

  it('copies its rows as their words, each link to a node of theirs as that node’s address, for a paste to make the reader’s own rows from', async () => {
    const [book = ''] = BOOKS
    const rows = await call<BlockWithPlacement[]>('get_children', { parentId: at(LIST) })
    const placementId = rows[0]?.placement.id ?? null
    const copied = copyOfNode(
      {
        rows: [
          { placementId, blockId: at(book) },
          { placementId: null, blockId: at(LIST), listed: true },
        ],
        mode: 'copy',
      },
      remote,
    )
    expect(copied).toMatchObject({ payload: null, count: 2 })
    expect(copied?.plain).toContain('** Note 1')
    expect(copied?.plain).toContain(`* [[http://${front.domain}/@${ana.author}/${LIST}][Reading list]]`)
    expect(copied?.plain).not.toContain('remote:')
  })

  it('refuses a call that would change the node, and one for a node whose instance the reader said no to', async () => {
    const args = { id: at(LIST), content: 'Mine now' }
    expect(() => nodeCall('update_block', args, remote, { from: () => null, live })).toThrow('read-only')
    yes = {}
    await expect(rowsOf(at(LIST))).rejects.toThrow('NotFound')
    expect(asked()).toBe(0)
  })
})

describe('a newer copy', () => {
  it('is read behind the one shown once it is due, and tells the rows that changed', async () => {
    const [book = '', other = ''] = BOOKS
    await rowsOf(at(LIST))
    heard = []
    await ana.rename(book, 'The Salt Road, again')
    clock += FRESH_MS
    expect((await rowsOf(at(LIST)))[0]).toBe('The Salt Road')
    await remote.idle()
    expect((await rowsOf(at(LIST)))[0]).toBe('The Salt Road, again')
    expect(heard).toHaveLength(1)
    expect(heard[0]?.blocks).toContain(at(book))
    expect(heard[0]?.blocks).not.toContain(at(other))
  })

  it('is gone with the reader’s yes, and the windows hear it', async () => {
    await rowsOf(at(LIST))
    heard = []
    remote.allow(front.domain, false)
    expect(heard[0]?.lists).toContain(at(LIST))
    expect(remote.indexNow(at(LIST))).toBeNull()
  })
})

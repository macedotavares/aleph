// Another person's node read by the app's own reads, from the instance to the
// row (docs/plans/network-2-links.md, section 8): which index answers for an
// id, what waits for the instance, what a newer copy tells the windows, how many
// indexes stay open, and what a node that was withdrawn still shows. Every name,
// handle and text is invented.

import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { FRESH_MS, REMOTE_OVER, TREE_READ_MOST, remoteNamedId, remotePartId, remotePropertiesId, remoteRowId, type BlockWithPlacement } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startProxiedInstance, type ProxyInstance } from '../../../test-support/proxy-instance.js'
import { BOOKS, LIST, NOTES } from '../../../test-support/reading-list.js'
import { publishAs, publishHostile, readingListRows, type HostileNodes, type RemoteAuthorFixture } from '../../../test-support/remote-author.js'
import { aimedFetch } from '../../../test-support/remote-reading.js'
import type { ScratchInstance } from '../../../test-support/scratch-instance.js'
import { copyOfNode, nodeCall } from '../ipc/node-calls.js'
import { HANDLERS } from '../ipc/registry.js'
import { AppError } from '../services/context.js'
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

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aleph-remote-indexes-'))
  clock = Date.parse('2026-12-24T10:00:00Z')
  heard = []
  yes = { [front.domain]: true }
  remote = open()
  front.counts.clear()
  front.delayMs = 0
})

afterEach(async () => {
  front.delayMs = 0
  await remote.close()
  rmSync(dir, { recursive: true, force: true })
})

const at = (id: string, author = ana.author): string => remoteRowId({ domain: front.domain, author, id })
const requests = (): number => [...front.counts.values()].reduce((sum, count) => sum + count, 0)
/** What the reader's own graph answers: it has none of these nodes. */
const own = (args: Record<string, unknown>): unknown => {
  const list = Object.values(args).find((value) => Array.isArray(value)) as unknown[] | undefined
  if (list === undefined) throw AppError.notFound(String(Object.values(args)[0]))
  return list.map((entry) => `own ${String(entry)}`)
}
const call = async <T>(channel: string, args: Record<string, unknown>, wait = true): Promise<T> => {
  const handler = HANDLERS[channel]
  if (handler === undefined) throw new Error(`no ${channel}`)
  const answer = nodeCall(channel, args, () => remote, { from: handler, own }, wait)
  if (answer === null) throw new Error(`${channel} is the reader's own`)
  return (await answer) as T
}
const rowsOf = async (parentId: string): Promise<string[]> => (await call<BlockWithPlacement[]>('get_children', { parentId })).map((row) => row.block.content)
const textOf = async (id: string): Promise<string> => (await call<{ content: string }>('get_block', { id })).content
const due = async (): Promise<void> => {
  clock += FRESH_MS
  await rowsOf(at(LIST)).catch(() => null)
  await remote.idle()
}
const [FIRST = '', SECOND = ''] = BOOKS

describe('a read of another person’s node', () => {
  it('reads the node once, then answers for it and every row under it with no more requests', async () => {
    expect(await rowsOf(at(LIST))).toHaveLength(BOOKS.length)
    const once = requests()
    expect(once).toBeGreaterThan(0)
    expect(await rowsOf(at(FIRST))).toEqual(['Note 1', 'Note 2', 'Note 3'])
    expect(await textOf(at(NOTES[4] ?? ''))).toBe('Note 5')
    expect(await call('get_block_tags', { blockId: at(FIRST) })).toMatchObject([{ tag: 'book' }])
    expect(requests()).toBe(once)
  })

  it('answers with the properties its node names and the list of them, and a property’s page stands under that node', async () => {
    const [rating] = await call<Array<{ key: string; propertyType: string; propertyId: string; values: Array<{ refBlockId: string }> }>>(
      'get_block_properties',
      { blockId: at(FIRST) },
    )
    expect(rating).toMatchObject({ key: 'Rating', propertyType: 'number' })
    expect(await textOf(rating?.values[0]?.refBlockId ?? '')).toBe('5')
    expect(await rowsOf(remotePropertiesId(at(FIRST)))).toEqual(['Rating'])
    expect(await textOf(rating?.propertyId ?? '')).toBe('Rating')
    expect(await call('get_block_ancestors', { blockId: rating?.propertyId })).toEqual([SHARED_BLOCK_ID, at(FIRST)])
  })

  it('answers after the app opened anew from the copy it kept, for a row, a tag and a property, and asks nothing', async () => {
    await rowsOf(at(LIST))
    for (const id of [
      at(NOTES[0] ?? ''),
      remoteNamedId({ domain: front.domain, author: ana.author }, 'tag', 'book'),
      remoteNamedId({ domain: front.domain, author: ana.author }, 'property', 'number:Rating'),
    ]) {
      await remote.close()
      remote = open()
      front.counts.clear()
      expect(await textOf(id)).not.toBe('')
      expect(requests()).toBe(0)
    }
  })

  it('makes nothing but the cache: no file, and no row in an index of the reader’s', async () => {
    await rowsOf(at(LIST))
    expect(readdirSync(dir).every((name) => name.startsWith('remote.db'))).toBe(true)
  })

  it('says where a list ends early, and reads none of its rows twice', async () => {
    const wide = await rowsOf(at(marlow.nodes.wide, marlow.author))
    expect(wide).toHaveLength(TREE_READ_MOST)
    expect(wide.at(-1)).toBe(REMOTE_OVER.answer)
  })

  it('copies rows as their words, each link to a node of theirs as that node’s address', async () => {
    const rows = await call<BlockWithPlacement[]>('get_children', { parentId: at(LIST) })
    const copied = copyOfNode(
      {
        rows: [
          { placementId: rows[0]?.placement.id ?? null, blockId: at(FIRST) },
          { placementId: null, blockId: at(LIST), listed: true },
        ],
        mode: 'cut',
      },
      remote,
    )
    expect(copied).toMatchObject({ payload: null, count: 2 })
    expect(copied?.plain).toContain('** Note 1')
    expect(copied?.plain).toContain(`${front.domain}/@${ana.author}/${LIST}][Reading list]]`)
    expect(JSON.stringify(copied)).not.toContain('remote:')
    expect(copyOfNode({ rows: [{ placementId: null, blockId: 'mine' }], mode: 'copy' }, remote)).toBeNull()
    expect(() =>
      copyOfNode(
        {
          rows: [
            { placementId: null, blockId: 'mine' },
            { placementId: null, blockId: at(FIRST) },
          ],
          mode: 'copy',
        },
        remote,
      ),
    ).toThrow('read-only')
  })
})

describe('an instance slow to answer', () => {
  it('holds up no call that is also about the reader’s rows: what is kept answers, and the rest follows as a change', async () => {
    front.delayMs = 400
    const started = performance.now()
    expect(await call('get_children_of', { parentIds: ['mine', at(LIST)] }, true)).toEqual(['own mine', `own ${at(LIST)}`])
    expect(performance.now() - started).toBeLessThan(300)
    await remote.idle()
    expect(await rowsOf(at(LIST))).toHaveLength(BOOKS.length)
  })

  it('is read for a call that is only about its node, which waits', async () => {
    front.delayMs = 50
    expect(await rowsOf(at(LIST))).toHaveLength(BOOKS.length)
  })

  it('that answers nothing leaves a row saying so, with the node’s own id', async () => {
    const gone = `localhost:1`
    yes[gone] = true
    const id = remoteRowId({ domain: gone, author: ana.author, id: LIST })
    expect(await textOf(id)).toContain('didn’t answer')
    expect(await rowsOf(id)).toEqual([])
  })
})

describe('a newer copy', () => {
  it('is read behind the one shown once it is five minutes old, and tells the rows that changed and no other', async () => {
    await rowsOf(at(LIST))
    heard = []
    await ana.rename(FIRST, 'The Salt Road, again')
    clock += FRESH_MS - 1
    await rowsOf(at(LIST))
    await remote.idle()
    expect(heard).toEqual([])
    clock += 1
    expect((await rowsOf(at(LIST)))[0]).toBe('The Salt Road')
    await remote.idle()
    expect((await rowsOf(at(LIST)))[0]).toBe('The Salt Road, again')
    expect(heard).toEqual([{ blocks: [at(FIRST)], lists: [remotePropertiesId(at(FIRST))] }])
    // The same copy read again tells nothing.
    await due()
    expect(heard).toHaveLength(1)
  })

  it('of a node read by its own id is the one its row shows in the node above it', async () => {
    await rowsOf(at(LIST))
    await ana.rename(SECOND, 'Lanterns, revised')
    clock += FRESH_MS
    await rowsOf(at(SECOND))
    await remote.idle()
    expect((await rowsOf(at(LIST)))[1]).toBe('Lanterns, revised')
  })

  it('never answers for what was unpublished: a row’s text leaves every open index, and the node’s is one row that says so', async () => {
    const bea = await publishAs(instance, {
      handle: 'bea',
      name: 'Bea Tan',
      rows: [
        {
          id: 'be000000-0000-4000-a000-00000000a001',
          content: 'Lists',
          children: [{ id: 'be000000-0000-4000-a000-00000000a002', content: 'A secret recipe' }],
        },
      ],
    })
    const [list, recipe] = ['be000000-0000-4000-a000-00000000a001', 'be000000-0000-4000-a000-00000000a002'].map((id) => at(id, bea.author))
    if (list === undefined || recipe === undefined) throw new Error('no ids')
    expect(await rowsOf(list)).toEqual(['A secret recipe'])
    await rowsOf(recipe)
    await bea.unpublish('be000000-0000-4000-a000-00000000a002')
    clock += FRESH_MS
    await rowsOf(recipe)
    await remote.idle()
    expect(JSON.stringify(await call('get_children', { parentId: list }))).not.toContain('secret')
    expect(await textOf(recipe)).not.toContain('secret')

    await bea.unpublish('be000000-0000-4000-a000-00000000a001')
    clock += FRESH_MS
    heard = []
    await rowsOf(list)
    await remote.idle()
    expect(heard[0]?.blocks).toContain(list)
    expect(await rowsOf(list)).toEqual([])
    expect(await textOf(list)).toContain('unpublished')
    expect(remote.answerNow(list, (ctx) => ctx.db.prepare("SELECT COUNT(*) FROM blocks WHERE content LIKE '%Lists%'").pluck().get())).toBe(0)
  })

  it('says so where the reader takes their yes back, and answers again with it', async () => {
    await rowsOf(at(LIST))
    heard = []
    front.counts.clear()
    remote.allow(front.domain, false)
    expect(remote.answerNow(at(LIST), () => 'text')).toBeNull()
    expect(await textOf(at(LIST))).toContain(front.domain)
    expect(await rowsOf(at(LIST))).toEqual([])
    await remote.idle()
    expect(heard[0]?.lists).toContain(at(LIST))
    expect(requests()).toBe(0)
    remote.allow(front.domain, true)
    expect(await rowsOf(at(LIST))).toHaveLength(BOOKS.length)
    // Another of the reader's computers can take it back too, in the settings alone.
    yes[front.domain] = false
    expect(await rowsOf(at(LIST))).toEqual([])
  })
})

describe('the open indexes', () => {
  it('are twelve at most, the one that answered longest ago going first, and one that is answering is closed once it has', async () => {
    // Every note is a node of its own here: with the list never read, no index holds two of them.
    const notes = NOTES.slice(0, 13).map((id) => at(id))
    const [oldest = '', second = ''] = notes
    for (const id of notes.slice(0, 12)) await textOf(id)
    await textOf(oldest)
    let held: (() => void) | undefined
    const reading = remote.answer(
      second,
      { rows: false, wait: false },
      async (ctx) => {
        await new Promise<void>((resolve) => (held = resolve))
        return ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(second)
      },
      () => null,
    )
    while (held === undefined) await new Promise((resolve) => setImmediate(resolve))
    // Twelve more take the place of every one of them, the one being read included.
    for (const id of NOTES.slice(13, 25)) await textOf(at(id))
    expect(notes.filter((id) => remote.answerNow(id, () => true) !== null)).toEqual([])
    held()
    expect(await reading).toBe('Note 2')
  })

  it('close with the service, which then answers as with nothing to read', async () => {
    await rowsOf(at(LIST))
    await remote.close()
    await expect(rowsOf(at(LIST))).rejects.toThrow('NotFound')
    expect(remote.answerNow(at(LIST), () => 'text')).toBeNull()
  })

  it('answer one question of many rows together, by the index that holds them', async () => {
    await rowsOf(at(LIST))
    expect(remote.together([at(FIRST), at('gone'), at(SECOND)])).toEqual([[at(FIRST), at(SECOND)], [at('gone')]])
    expect(remote.together([remotePartId(at(FIRST), '0')])).toHaveLength(1)
  })
})

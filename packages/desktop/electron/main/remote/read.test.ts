// Reading another person's node into remote.db (the N5 plan's §4.2 to §4.4 and
// §4.10): each refusal's state, the copy kept when the instance doesn't answer,
// the text dropped at once when the author withdraws the node, and the limits on
// an answer, which a proxy in front of the scratch instance pushes past as a
// hostile instance would. Against two scratch instances, the first served at the
// proxy's domain so the author's claim names it. Every name, handle and text is
// invented.

import { ANSWER_BYTES_MOST, BLOCK_BYTES_MOST, TREE_READ_MOST, type SignedBlock } from '@aleph/shared'
import { instanceClient } from '@aleph/shared/instance-api'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startProxiedInstance, type ProxyInstance } from '../../../test-support/proxy-instance.js'
import { BOOKS, LIST } from '../../../test-support/reading-list.js'
import { HOSTILE, publishAs, publishHostile, readingListRows, type HostileNodes, type RemoteAuthorFixture } from '../../../test-support/remote-author.js'
import { openTestCache, testReader, type TestCache } from '../../../test-support/remote-reading.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { headOf, readHead, readUnder, underOf } from './read.js'
import { blockOf, dropUnasked, keptBytes, makeRoom, nodeOf } from './store.js'

const MIB = 1024 * 1024

let first: ScratchInstance
let front: ProxyInstance
let second: ScratchInstance
let marlow: RemoteAuthorFixture & { nodes: HostileNodes }
let cache: TestCache
let handles = 0

beforeAll(async () => {
  ;({ instance: first, proxy: front } = await startProxiedInstance({ registration: 'open' }))
  second = await startScratchInstance({ registration: 'open' })
  marlow = await publishHostile(first)
}, 60_000)

afterAll(async () => {
  await front.stop()
  await first.stop()
  await second.stop()
})

beforeEach(() => {
  cache = openTestCache()
  front.tamper = null
  front.counts.clear()
})

afterEach(() => {
  cache.close()
})

/** Ana on the first instance under a handle of her own for this test, with her reading list. */
const ana = () => publishAs(first, { handle: `ana-${String(++handles)}`, name: 'Ana Lima', rows: [readingListRows()] })
const listOf = (author: RemoteAuthorFixture) => ({ domain: front.domain, author: author.author, id: LIST })
const reader = () => testReader()
const asked = (path: string): number => front.counts.get(path) ?? 0

describe('readHead', () => {
  it('keeps and shows a node that passed its check, with its author from their checked claim and card', async () => {
    const author = await ana()
    const reference = listOf(author)

    const head = await readHead(cache.db, reference, reader())

    expect(head).toMatchObject({
      reference,
      state: 'shown',
      name: 'Reading list',
      row: { id: LIST, content: 'Reading list', icon: '📚', rows: 12 },
      author: { handle: author.address(LIST).split('/@')[1]?.split('/')[0], name: 'Ana Lima', domain: front.domain },
    })
    expect(head.readAt).not.toBeNull()
    expect(blockOf(cache.db, author.author, LIST)?.state).toBe('shown')
  })

  it('asks for the removal of a signer and for the author once in five minutes, and for the node each time', async () => {
    const author = await ana()

    await readHead(cache.db, listOf(author), reader())
    await readHead(cache.db, listOf(author), reader())

    expect(asked(`/v1/blocks/${author.author}/${LIST}`)).toBe(2)
    expect(asked(`/v1/authors/${author.author}`)).toBe(1)
    expect([...front.counts.keys()].filter((path) => path.startsWith('/v1/people/'))).toHaveLength(1)
  })

  it('drops the node’s text at once when its author unpublishes it, and keeps its state and date', async () => {
    const author = await ana()
    const reference = listOf(author)
    await readUnder(cache.db, reference, LIST, reader())
    expect(keptBytes(cache.db, author.author)).toBeGreaterThan(0)

    await author.unpublish(LIST)
    const head = await readHead(cache.db, reference, reader())

    expect(head).toMatchObject({ state: 'unpublished', row: null, name: null })
    expect(head.since).toMatch(/^\d{4}-\d{2}-\d{2}T/u)
    expect(blockOf(cache.db, author.author, LIST)).toBeNull()
    expect(blockOf(cache.db, author.author, BOOKS[0] ?? '')).toBeNull()
    expect(keptBytes(cache.db, author.author)).toBe(0)
    expect(nodeOf(cache.db, author.author, LIST)).toMatchObject({ state: 'unpublished', blocks: 0 })
  })

  it('keeps the text of a node the reader placed when its author unpublishes it, and lets it go once the reader has not', async () => {
    const author = await ana()
    const reference = listOf(author)
    await readUnder(cache.db, reference, LIST, reader())
    const rows = underOf(cache.db, reference, LIST).rows.map((row) => row.content)

    await author.unpublish(LIST)
    const head = await readHead(cache.db, reference, { ...reader(), placed: () => true })

    expect(head).toMatchObject({ state: 'unpublished', name: 'Reading list', row: { content: 'Reading list' } })
    expect(underOf(cache.db, reference, LIST).rows.map((row) => row.content)).toEqual(rows)
    makeRoom(cache.db, { keep: { author: author.author, id: 'another' }, authorMost: 0, allMost: 0 })
    await dropUnasked(cache.db, Number.MAX_SAFE_INTEGER)
    expect(headOf(cache.db, reference).row).not.toBeNull()

    expect(await readHead(cache.db, reference, { ...reader(), placed: () => false })).toMatchObject({ state: 'unpublished', row: null })
    expect(underOf(cache.db, reference, LIST).rows).toEqual([])
  })

  it('believes no unpublishing without its signed request, and then shows nothing and drops nothing', async () => {
    const author = await ana()
    const reference = listOf(author)
    await readHead(cache.db, reference, reader())
    await author.unpublish(LIST)
    front.tamper = (_, json) => {
      const refusal = json as { error?: { tombstone?: unknown } }
      delete refusal.error?.tombstone
      return refusal
    }

    const head = await readHead(cache.db, reference, reader())

    expect(head).toMatchObject({ state: 'unchecked', row: null })
    expect(blockOf(cache.db, author.author, LIST)?.state).toBe('shown')
  })

  it('drops the text of a node its instance holds back, or whose author left, and keeps the date they left', async () => {
    const held = await ana()
    const gone = await ana()
    await readHead(cache.db, listOf(held), reader())
    await readHead(cache.db, listOf(gone), reader())

    await held.removeDevice()
    await gone.leave()

    expect(await readHead(cache.db, listOf(held), reader())).toMatchObject({ state: 'withheld', row: null })
    const left = await readHead(cache.db, listOf(gone), reader())
    expect(left).toMatchObject({ state: 'left', row: null })
    expect(left.since).toMatch(/^\d{4}-\d{2}-\d{2}T/u)
    expect(keptBytes(cache.db, held.author) + keptBytes(cache.db, gone.author)).toBe(0)
  })

  it('follows an author to the new place their release names, remembers it, and shows the node from there', async () => {
    const author = await ana()
    const reference = listOf(author)
    await readHead(cache.db, reference, reader())
    await author.leave(second.domain)
    await publishAs(second, { handle: 'ana-moved', name: 'Ana Lima', rows: [readingListRows()], keys: author.keys })

    const head = await readHead(cache.db, reference, reader())
    const under = await readUnder(cache.db, reference, LIST, reader())

    expect(head).toMatchObject({ state: 'shown', row: { content: 'Reading list' }, author: { domain: second.domain, movedFrom: front.domain } })
    expect(nodeOf(cache.db, author.author, LIST)?.domain).toBe(second.domain)
    expect(under.rows.map((row) => row.id)).toEqual(BOOKS)
  })

  it('reads a node the instance doesn’t hold as missing, an answer that is no instance’s as such, and a later form as newer', async () => {
    const author = await ana()
    const at = (id: string) => ({ domain: front.domain, author: author.author, id })

    expect((await readHead(cache.db, at('not-a-node'), reader())).state).toBe('missing')
    front.tamper = () => ({ hello: 'world' })
    expect((await readHead(cache.db, at(LIST), reader())).state).toBe('not-instance')
    front.tamper = (_, json) => ({ ...(json as SignedBlock), block: { ...(json as SignedBlock).block, v: 2 } })
    expect((await readHead(cache.db, at(BOOKS[1] ?? ''), reader())).state).toBe('newer')
  })

  it('shows a node of 300 KB as too large, and gives up an answer of 3 MiB', async () => {
    const heavy = marlow.ids[marlow.ids.indexOf(marlow.nodes.heavy) + 2] ?? ''
    const author = await ana()

    const block = await readHead(cache.db, { domain: front.domain, author: marlow.author, id: heavy }, reader())
    front.tamper = (_, json) => ({ ...(json as object), padding: 'x'.repeat(3 * MIB) })
    const answer = await readHead(cache.db, listOf(author), reader())

    expect(block).toMatchObject({ state: 'too-large', row: null })
    expect(blockOf(cache.db, marlow.author, heavy)).toMatchObject({ state: 'too-large', signed: null })
    expect(answer).toMatchObject({ state: 'too-large', row: null })
  })
})

describe('the cache alone', () => {
  it('answers what a row shows and the rows under it with no request, and nothing for a node never read', async () => {
    const author = await ana()
    const reference = listOf(author)
    expect(headOf(cache.db, reference)).toEqual({ reference, state: 'reading', row: null, name: null, author: null, readAt: null })
    expect(underOf(cache.db, reference, LIST)).toEqual({ fields: [], rows: [], total: 0, over: 'none' })
    const under = await readUnder(cache.db, reference, LIST, reader())
    const head = await readHead(cache.db, reference, reader())
    front.counts.clear()

    expect(headOf(cache.db, reference)).toEqual(head)
    expect(underOf(cache.db, reference, LIST)).toEqual({ ...under, state: undefined, over: 'none' })
    expect(front.counts.size).toBe(0)
  })

  it('shows nothing under a node its author withdrew, though another node still keeps its rows', async () => {
    const author = await ana()
    const list = listOf(author)
    const book = { ...list, id: BOOKS[0] ?? '' }
    await readUnder(cache.db, list, LIST, reader())
    await readUnder(cache.db, book, book.id, reader())

    await author.unpublish(book.id)
    await readHead(cache.db, book, reader())

    expect(headOf(cache.db, book)).toMatchObject({ state: 'unpublished', row: null })
    expect(underOf(cache.db, book, book.id).rows).toEqual([])
    expect(underOf(cache.db, list, book.id).rows).toHaveLength(3)
  })
})

describe('readUnder', () => {
  it('reads the rows under a node and under one of them, with their properties', async () => {
    const author = await ana()
    const reference = listOf(author)

    const list = await readUnder(cache.db, reference, LIST, reader())
    const book = await readUnder(cache.db, reference, BOOKS[0] ?? '', reader())

    expect(list).toMatchObject({ state: 'shown', total: 12, over: 'none', fields: [] })
    expect(list.rows.map((row) => row.id)).toEqual(BOOKS)
    expect(list.rows[0]).toMatchObject({ note: 'Bea lent me this', task: 'done', tags: ['book'], icon: '🌒', rows: 3, fields: 1 })
    expect(book).toMatchObject({ state: 'shown', total: 3, fields: [{ name: 'Rating', values: ['5'] }] })
    expect(nodeOf(cache.db, author.author, LIST)?.treeReadAt).not.toBeNull()
  })

  it('reads no block the node doesn’t keep, so a read under one reference can’t fill it with another node', async () => {
    const author = await ana()

    const under = await readUnder(cache.db, listOf(author), BOOKS[0] ?? '', reader())

    expect(under).toMatchObject({ state: 'missing', rows: [] })
    expect(front.counts.size).toBe(0)
  })

  it('keeps the copy when the instance doesn’t answer, and shows it with that state', async () => {
    const author = await ana()
    const reference = listOf(author)
    await readUnder(cache.db, reference, LIST, reader())
    const readAt = nodeOf(cache.db, author.author, LIST)?.readAt

    await first.halt()
    try {
      const head = await readHead(cache.db, reference, reader())
      const under = await readUnder(cache.db, reference, LIST, reader())

      expect(head).toMatchObject({ state: 'unreachable', row: { content: 'Reading list' }, readAt })
      expect(under).toMatchObject({ state: 'unreachable', total: 12 })
      expect(under.rows).toHaveLength(12)
    } finally {
      await first.restart({ registration: 'open' })
    }
  }, 30_000)

  it(`takes ${String(TREE_READ_MOST)} blocks of a node with ${String(HOSTILE.rows)} rows under it, and says the answer was cut`, async () => {
    const under = await readUnder(cache.db, { domain: front.domain, author: marlow.author, id: marlow.nodes.wide }, marlow.nodes.wide, reader())

    expect(under).toMatchObject({ state: 'shown', total: HOSTILE.rows, over: 'answer' })
    expect(under.rows).toHaveLength(TREE_READ_MOST - 1)
  })

  it(`takes the first ${String(TREE_READ_MOST)} blocks of an answer that holds about twice as many, whatever it holds`, async () => {
    const { wide } = marlow.nodes
    const start = marlow.ids.indexOf(wide) + 1
    const rest = marlow.ids.slice(start + TREE_READ_MOST - 1, start + HOSTILE.rows)
    const client = instanceClient({ origin: first.origin })
    const more = await Promise.all(rest.map((id) => client.readBlock({ params: { author: marlow.author, id } })))
    const extra = more.flatMap((answer) => (answer.ok ? [answer.value] : []))
    expect(extra).toHaveLength(HOSTILE.rows - (TREE_READ_MOST - 1))
    // A signed block of a short row is about 800 bytes, so 3,000 of them are over 2 MiB: the answer is filled to just under it.
    let held = 0
    front.tamper = (path, json) => {
      if (!path.endsWith('/tree')) return json
      const tree = json as { blocks: SignedBlock[] }
      const blocks = [...tree.blocks]
      for (let bytes = JSON.stringify(tree).length; bytes < ANSWER_BYTES_MOST - 4096; ) {
        const next = extra[blocks.length % extra.length]
        if (next === undefined) break
        blocks.push(next)
        bytes += JSON.stringify(next).length + 1
      }
      held = blocks.length
      return { ...tree, blocks }
    }

    const under = await readUnder(cache.db, { domain: front.domain, author: marlow.author, id: wide }, wide, reader())

    // Every block past the first thousand is a row of the node, which shows that none of them was read.
    expect(held).toBeGreaterThan(2 * TREE_READ_MOST)
    expect(under).toMatchObject({ state: 'shown', total: HOSTILE.rows, over: 'answer' })
    expect(under.rows).toHaveLength(TREE_READ_MOST - 1)
    expect(asked(`/v1/blocks/${marlow.author}/${wide}/tree`)).toBe(1)
  })

  it('asks again for 200 blocks when an answer is over 2 MiB, and gives it up when that is over too', async () => {
    const { wide } = marlow.nodes
    const reference = { domain: front.domain, author: marlow.author, id: wide }
    const tree = `/v1/blocks/${marlow.author}/${wide}/tree`
    let answers = 0
    front.tamper = (_, json) => (++answers === 1 ? { ...(json as object), padding: 'x'.repeat(3 * MIB) } : json)

    const smaller = await readUnder(cache.db, reference, wide, reader())
    front.tamper = (_, json) => ({ ...(json as object), padding: 'x'.repeat(3 * MIB) })
    const over = await readUnder(cache.db, reference, wide, reader())

    expect(smaller).toMatchObject({ state: 'shown', over: 'answer' })
    expect(smaller.rows).toHaveLength(199)
    expect(over.state).toBe('too-large')
    expect(nodeOf(cache.db, marlow.author, wide)?.state).toBe('too-large')
    expect(asked(tree)).toBe(4)
  })

  it(`shows a block over ${String(BLOCK_BYTES_MOST / 1024)} KB as too large, and its neighbours whole`, async () => {
    const { heavy } = marlow.nodes

    const under = await readUnder(cache.db, { domain: front.domain, author: marlow.author, id: heavy }, heavy, reader())

    expect(under.rows.map((row) => [row.content, row.state])).toEqual([
      ['Before', undefined],
      ['', 'too-large'],
      ['After', undefined],
    ])
  })
})

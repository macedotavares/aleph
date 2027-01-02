// The test author and the proxy instance, which N5's tests of reading another
// person's nodes are built on (the N5 plan's step 4), against scratch
// instances. Every name, handle and text is invented.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkSignedBlock, checkSignedHandleClaim } from '@aleph/identity'
import { present, type SignedBlock } from '@aleph/shared'
import { instanceClient } from '@aleph/shared/instance-api'
import { startProxiedInstance, startProxyInstance, type ProxyInstance } from './proxy-instance.js'
import { BOOKS, LIST, NOTES } from './reading-list.js'
import { HOSTILE, publishAs, publishHostile, readingListRows } from './remote-author.js'
import { startScratchInstance, type ScratchInstance } from './scratch-instance.js'

let first: ScratchInstance
let second: ScratchInstance
let proxy: ProxyInstance

beforeAll(async () => {
  first = await startScratchInstance({ registration: 'open' })
  second = await startScratchInstance({ registration: 'open' })
  proxy = await startProxyInstance(first)
}, 60_000)

afterAll(async () => {
  await proxy.stop()
  await first.stop()
  await second.stop()
})

const ana = (instance: ScratchInstance, handle: string) => publishAs(instance, { handle, name: 'Ana Lima', rows: [readingListRows()] })

async function treeOf(origin: string, author: string, id: string): Promise<SignedBlock[]> {
  const answer = await instanceClient({ origin }).readTree({ params: { author, id }, query: { limit: '9999' } })
  if (!answer.ok) throw new Error(`readTree answered ${answer.code}`)
  return answer.value.blocks
}

describe('publishAs', () => {
  it('publishes the reading list, whose 40 blocks each pass checkSignedBlock', async () => {
    const author = await ana(first, 'ana')

    const blocks = await treeOf(first.origin, author.author, LIST)

    expect(blocks.map((signed) => signed.block.id).sort()).toEqual([LIST, ...BOOKS, ...NOTES].sort())
    expect(author.ids).toHaveLength(40)
    expect(author.ids[0]).toBe(LIST)
    for (const signed of blocks) expect(checkSignedBlock(signed, { removals: [] })).toMatchObject({ ok: true })
    const book = present(blocks.find((signed) => signed.block.id === BOOKS[0])).block
    expect(book).toMatchObject({ note: 'Bea lent me this', task: 'done', tags: ['book'], icon: '🌒', properties: [{ name: 'Rating' }] })
    expect(author.address(LIST)).toBe(`${first.origin}/@ana/${LIST}`)
  })

  it('renames a node, changes the card, unpublishes a book and removes the signing computer', async () => {
    const author = await ana(first, 'ana-changes')
    const client = instanceClient({ origin: first.origin })
    const read = (id: string) => client.readBlock({ params: { author: author.author, id } })

    await author.rename(LIST, 'Books of 2026')
    await author.rename(LIST, 'Books of this year')
    await author.setName('Ana L.')
    await author.unpublish(present(BOOKS[0]))

    expect(await read(LIST)).toMatchObject({ ok: true, value: { block: { content: 'Books of this year' } } })
    expect(await client.readAuthor({ params: { author: author.author } })).toMatchObject({ ok: true, value: { profile: { profile: { name: 'Ana L.' } } } })
    expect(await read(present(NOTES[0]))).toMatchObject({ ok: false, code: 'unpublished' })
    expect(await treeOf(first.origin, author.author, LIST)).toHaveLength(36)
    await author.removeDevice()
    expect(await read(LIST)).toMatchObject({ ok: false, code: 'withheld' })
  })

  it('leaves for a second instance, where the same key publishes the list again', async () => {
    const author = await ana(first, 'ana-moves')

    await author.leave(second.domain)
    const moved = await publishAs(second, { handle: 'ana', name: 'Ana Lima', rows: [readingListRows()], keys: author.keys })

    const gone = await instanceClient({ origin: first.origin }).readBlock({ params: { author: author.author, id: LIST } })
    expect(gone).toMatchObject({ ok: false, code: 'released', error: { release: { release: { moved_to: second.domain } } } })
    expect(moved.author).toBe(author.author)
    expect(await treeOf(second.origin, moved.author, LIST)).toHaveLength(40)
  })
})

describe('the proxy', () => {
  it('counts a read once, and a block it changes on the way fails its check', async () => {
    const author = await ana(first, 'ana-proxy')
    proxy.counts.clear()
    proxy.tamper = (_, json) => {
      const tree = json as { blocks: SignedBlock[] }
      present(tree.blocks[0]).block.content = 'Changed on the way'
      return tree
    }

    const blocks = await treeOf(proxy.origin, author.author, LIST)
    proxy.tamper = null

    expect([...proxy.counts]).toEqual([[`/v1/blocks/${author.author}/${LIST}/tree`, 1]])
    const checks = blocks.map((signed) => checkSignedBlock(signed, { removals: [] }).ok)
    expect(checks.filter((ok) => !ok)).toHaveLength(1)
    expect(checks[0]).toBe(false)
  })
})

describe('an instance served at a proxy’s domain', () => {
  it('takes a claim for that domain, and answers through the proxy with documents that name it', async () => {
    const { instance, proxy: front } = await startProxiedInstance({ registration: 'open' })
    try {
      const author = await ana(instance, 'ana')
      const client = instanceClient({ origin: front.origin })

      const known = await client.wellKnown({ query: { name: 'ana' } })
      const read = await client.readAuthor({ params: { author: author.author } })
      const block = await client.readBlock({ params: { author: author.author, id: LIST } })

      expect(instance.domain).toBe(front.domain)
      expect(author.address(LIST)).toBe(`${front.origin}/@ana/${LIST}`)
      expect(known).toMatchObject({ ok: true, value: { names: { ana: author.author } } })
      if (!read.ok || read.value.claim === undefined) throw new Error('readAuthor answered no claim')
      expect(read.value.claim.claim.domain).toBe(front.domain)
      expect(checkSignedHandleClaim(read.value.claim, { removals: [] })).toMatchObject({ ok: true })
      expect(block).toMatchObject({ ok: true, value: { block: { content: 'Reading list' } } })
    } finally {
      await front.stop()
      await instance.stop()
    }
  })
})

describe('signing with another computer', () => {
  it('signs later blocks with a new computer the person vouches for, and removes that one alone', async () => {
    const author = await ana(first, 'ana-computers')
    const client = instanceClient({ origin: first.origin })
    const read = (id: string) => client.readBlock({ params: { author: author.author, id } })
    const before = await read(present(BOOKS[1]))

    author.addComputer()
    await author.rename(present(BOOKS[1]), 'Signed elsewhere')
    const after = await read(present(BOOKS[1]))
    await author.removeDevice()

    if (!before.ok || !after.ok) throw new Error('readBlock refused a book')
    expect(after.value.signer.device).not.toBe(before.value.signer.device)
    expect(after.value.signer.statement.issuer).toBe(author.author)
    expect(checkSignedBlock(after.value, { removals: [] })).toMatchObject({ ok: true })
    expect(await read(present(BOOKS[1]))).toMatchObject({ ok: false, code: 'withheld' })
    expect(await read(LIST)).toMatchObject({ ok: true })
  })
})

describe('publishHostile', () => {
  it('publishes a name, a chain, a wide node, a heavy block and a formula as a hostile author would', async () => {
    const author = await publishHostile(second)
    const { nodes } = author
    const rootOf = async (id: string) => present((await treeOf(second.origin, author.author, id))[0]).block

    const name = (await rootOf(nodes.name)).content
    expect(name).toHaveLength(HOSTILE.nameChars)
    for (const part of ['\n* Heading', ']]', '"', '}', '\u202e']) expect(name).toContain(part)
    expect(await treeOf(second.origin, author.author, nodes.chain)).toHaveLength(HOSTILE.levels + 1)
    expect((await rootOf(nodes.wide)).children).toHaveLength(HOSTILE.rows)
    const heavy = await treeOf(second.origin, author.author, nodes.heavy)
    expect(heavy.map((signed) => signed.block.content.length).sort((a, b) => b - a)[0]).toBe(HOSTILE.bytes)
    expect(heavy).toHaveLength(4)
    expect((await rootOf(nodes.formula)).content).toContain('{=1+1}')
  }, 30_000)
})

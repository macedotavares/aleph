// Nothing of another person's shows before its check (the N5 plan's §4.2, D11):
// a block whose text, author or id was changed, a block of another author or a
// row its root never names, and a block whose signing computer was removed. The
// first cases check blocks signed here. The others read through a proxy that
// changes what a scratch instance answers, as an instance that lies would. Every
// name, handle and text is invented.

import { makeDeviceStatement, makeRemoval, newSeed, publicKeyOf, publishedBlock, signBlock } from '@aleph/identity'
import { SIGNERS_MOST, type PublishedBlock, type SignedBlock } from '@aleph/shared'
import { instanceClient } from '@aleph/shared/instance-api'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startProxiedInstance, type ProxyInstance } from '../../../test-support/proxy-instance.js'
import { BOOKS, LIST } from '../../../test-support/reading-list.js'
import { publishAs, readingListRows } from '../../../test-support/remote-author.js'
import { openTestCache, testReader, type TestCache } from '../../../test-support/remote-reading.js'
import type { ScratchInstance } from '../../../test-support/scratch-instance.js'
import { checked } from './check.js'
import { readHead, readUnder } from './read.js'
import { blockOf } from './store.js'

/** A person with one computer, who signs blocks here. */
function personHere() {
  const person = newSeed()
  const device = newSeed()
  const author = publicKeyOf(person)
  const signer = { device: publicKeyOf(device), statement: makeDeviceStatement(person, publicKeyOf(device), Date.now()) }
  const at = Date.now()
  const sign = (id: string, content: string): SignedBlock =>
    signBlock(publishedBlock({ id, author, content, createdAt: at, updatedAt: at, publishedAt: at }), device, signer)
  return { author, person, signer, sign }
}

describe('checked', () => {
  const ana = personHere()
  const bea = personHere()
  const asked = { author: ana.author, id: 'list', removals: [] }
  /** `signed` with its body changed after it was signed. */
  const changed = (signed: SignedBlock, change: Partial<PublishedBlock>): SignedBlock => ({ ...signed, block: { ...signed.block, ...change } })

  it('passes a block signed by its author, asked for by its id', () => {
    expect(checked(ana.sign('list', 'Reading list'), asked)).toMatchObject({ ok: true })
  })

  it('refuses a block whose text changed after it was signed', () => {
    expect(checked(changed(ana.sign('list', 'Reading list'), { content: 'Changed on the way' }), asked)).toEqual({ ok: false, state: 'unchecked' })
  })

  it('refuses a block whose author was swapped after it was signed', () => {
    expect(checked(changed(bea.sign('list', 'Reading list'), { author: ana.author }), asked)).toEqual({ ok: false, state: 'unchecked' })
  })

  it('refuses a block another author signed, under this reference', () => {
    expect(checked(bea.sign('list', 'Reading list'), asked)).toEqual({ ok: false, state: 'unchecked' })
  })

  it('refuses a block whose id is not the one asked for, signed or swapped', () => {
    expect(checked(ana.sign('book', 'A book'), asked)).toEqual({ ok: false, state: 'unchecked' })
    expect(checked(changed(ana.sign('book', 'A book'), { id: 'list' }), asked)).toEqual({ ok: false, state: 'unchecked' })
  })

  it('refuses a block whose signing computer its person removed', () => {
    const removal = makeRemoval(ana.person, ana.signer.device, Date.now())

    expect(checked(ana.sign('list', 'Reading list'), { ...asked, removals: [removal] })).toEqual({ ok: false, state: 'removed' })
  })

  it('reads a block of a later version as newer, and anything that is no block as unchecked', () => {
    expect(checked(changed(ana.sign('list', 'Reading list'), { v: 2 as 1 }), asked)).toEqual({ ok: false, state: 'newer' })
    expect(checked({ block: 'Reading list' }, asked)).toEqual({ ok: false, state: 'unchecked' })
    expect(checked(null, asked)).toEqual({ ok: false, state: 'unchecked' })
  })
})

describe('reading through an instance that lies', () => {
  let instance: ScratchInstance
  let proxy: ProxyInstance
  let cache: TestCache

  beforeAll(async () => {
    ;({ instance, proxy } = await startProxiedInstance({ registration: 'open' }))
  }, 60_000)

  afterAll(async () => {
    await proxy.stop()
    await instance.stop()
  })

  beforeEach(() => {
    cache = openTestCache()
    proxy.tamper = null
    proxy.counts.clear()
  })

  afterEach(() => {
    cache.close()
  })

  const reader = () => testReader()

  it('shows none of a block of another author that the instance answers under this reference', async () => {
    const ana = await publishAs(instance, { handle: 'ana-swap', name: 'Ana Lima', rows: [readingListRows()] })
    const bea = await publishAs(instance, { handle: 'bea-swap', name: 'Bea Costa', rows: [readingListRows()] })
    const beas = await instanceClient({ origin: instance.origin }).readBlock({ params: { author: bea.author, id: LIST } })
    proxy.tamper = (path, json) => (path === `/v1/blocks/${ana.author}/${LIST}` && beas.ok ? beas.value : json)
    const reference = { domain: proxy.domain, author: ana.author, id: LIST }

    const head = await readHead(cache.db, reference, reader())

    expect(head).toMatchObject({ state: 'unchecked', row: null, name: null })
    expect(blockOf(cache.db, ana.author, LIST)).toMatchObject({ state: 'unchecked', signed: null })
  })

  it('shows none of a row the root never names, though the answer holds it signed by the same author', async () => {
    const ana = await publishAs(instance, { handle: 'ana-loose', name: 'Ana Lima', rows: [readingListRows(), { content: 'A loose note' }] })
    const loose = ana.ids.at(-1) ?? ''
    const looseBlock = await instanceClient({ origin: instance.origin }).readBlock({ params: { author: ana.author, id: loose } })
    proxy.tamper = (path, json) => {
      if (!path.endsWith('/tree') || !looseBlock.ok) return json
      const tree = json as { blocks: SignedBlock[] }
      return { ...tree, blocks: [...tree.blocks, looseBlock.value] }
    }
    const reference = { domain: proxy.domain, author: ana.author, id: LIST }

    const under = await readUnder(cache.db, reference, LIST, reader())

    expect(under.rows.map((row) => row.id)).toEqual(BOOKS)
    expect(under.rows.every((row) => row.state === undefined)).toBe(true)
    expect(blockOf(cache.db, ana.author, loose)).toBeNull()
  })

  it(`shows the rows of the first ${String(SIGNERS_MOST)} signing computers of an author who signs with 20, and looks up no more`, async () => {
    const notes = Array.from({ length: 20 }, (_, n) => ({ content: `Note ${String(n + 1)}` }))
    const ana = await publishAs(instance, { handle: 'ana-computers', name: 'Ana Lima', rows: [{ content: 'Notes from many computers', children: notes }] })
    const [root = '', ...children] = ana.ids
    for (const [n, child] of children.entries()) {
      ana.addComputer()
      await ana.rename(child, `Note ${String(n + 1)}, signed elsewhere`)
    }
    const reference = { domain: proxy.domain, author: ana.author, id: root }
    proxy.counts.clear()

    const under = await readUnder(cache.db, reference, root, reader())

    const lookups = [...proxy.counts].filter(([path]) => path.startsWith('/v1/people/'))
    expect(lookups).toHaveLength(SIGNERS_MOST)
    // The root's computer is the first of the sixteen, so fifteen of the twenty notes show.
    expect(under.rows.filter((row) => row.state === undefined)).toHaveLength(SIGNERS_MOST - 1)
    expect(under.rows.filter((row) => row.state === 'too-many-signers')).toHaveLength(20 - (SIGNERS_MOST - 1))
    for (const row of under.rows.filter((each) => each.state === 'too-many-signers')) expect(row.content).toBe('')
  })
})

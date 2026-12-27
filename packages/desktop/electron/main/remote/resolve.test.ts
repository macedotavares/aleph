// Handle resolution from the reader's side (the N5 plan's §4.2): a page
// address, the typed form and an address holding a key each become the same
// reference, a static file's instance and a signed release's new place are
// followed once, and a public answer can't aim the reader at this computer.
// Against two scratch instances, the first behind a proxy that serves its
// domain. Every name, handle and text is invented.

import { referenceAddress } from '@aleph/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startProxiedInstance, type ProxyInstance } from '../../../test-support/proxy-instance.js'
import { LIST } from '../../../test-support/reading-list.js'
import { publishAs, publishHostile, readingListRows, type RemoteAuthorFixture } from '../../../test-support/remote-author.js'
import { testReader } from '../../../test-support/remote-reading.js'
import { startScratchInstance, type ScratchInstance } from '../../../test-support/scratch-instance.js'
import { mayFollow, resolve } from './resolve.js'

let first: ScratchInstance
let front: ProxyInstance
let second: ScratchInstance
let ana: RemoteAuthorFixture

beforeAll(async () => {
  ;({ instance: first, proxy: front } = await startProxiedInstance({ registration: 'open' }))
  second = await startScratchInstance({ registration: 'open' })
  ana = await publishAs(first, { handle: 'ana', name: 'Ana Lima', rows: [readingListRows()] })
}, 60_000)

afterAll(async () => {
  await front.stop()
  await first.stop()
  await second.stop()
})

beforeEach(() => {
  front.tamper = null
  front.replay.clear()
  front.counts.clear()
})

const none = (): string | null => null
const resolved = (text: string, aimed: Record<string, string> = {}, own: (author: string, id: string) => string | null = none) =>
  resolve(text, { clientOf: testReader(aimed).clientOf, own })

describe('resolve', () => {
  it('makes a page address the reference to the node, named with its text', async () => {
    expect(await resolved(ana.address(LIST))).toEqual({
      ok: true,
      reference: { domain: front.domain, author: ana.author, id: LIST },
      name: 'Reading list',
      own: null,
    })
  })

  it('makes the typed form, an address with a query and a fragment, and an address holding the key the same reference', async () => {
    const reference = { domain: front.domain, author: ana.author, id: LIST }

    expect(await resolved(`@ana@${front.domain}/${LIST}`)).toMatchObject({ ok: true, reference })
    expect(await resolved(`  ${ana.address(LIST)}?from=2#top  `)).toMatchObject({ ok: true, reference })
    front.counts.clear()
    expect(await resolved(referenceAddress(reference))).toMatchObject({ ok: true, reference })
    // A key needs no name resolved.
    expect(front.counts.has('/.well-known/aleph.json')).toBe(false)
  })

  it('answers the reader’s own block when the node is one of theirs that is live here', async () => {
    const own = (author: string, id: string) => (author === ana.author && id === LIST ? 'mine-1' : null)

    expect(await resolved(ana.address(LIST), {}, own)).toMatchObject({ ok: true, own: 'mine-1' })
  })

  it('says why a text didn’t become a reference: no address, no such name, no such node, no answer', async () => {
    expect(await resolved('Reading list')).toEqual({ ok: false, failure: 'not-an-address', domain: null, handle: null })
    expect(await resolved(`${front.origin}/@nobody/${LIST}`)).toEqual({ ok: false, failure: 'no-name', domain: front.domain, handle: 'nobody' })
    expect(await resolved(`${front.origin}/@ana/not-a-node`)).toMatchObject({ ok: false, failure: 'missing', handle: 'ana' })
    expect(await resolved(`http://localhost:1/@ana/${LIST}`)).toMatchObject({ ok: false, failure: 'unreachable', domain: 'localhost:1' })
  })

  it('resolves a former name to the same key', async () => {
    const bea = await publishAs(first, { handle: 'bea-before', name: 'Bea Costa', rows: [{ content: 'Garden plans' }] })
    await bea.claimHandle('bea-after')

    expect(await resolved(bea.address(bea.ids[0] ?? ''))).toMatchObject({ ok: true, reference: { author: bea.author } })
  })

  it('follows the instance a static file names, once', async () => {
    const bea = await publishAs(second, { handle: 'bea-static', name: 'Bea Costa', rows: [{ content: 'Garden plans' }] })
    const id = bea.ids[0] ?? ''
    front.tamper = (path, json) => (path === '/.well-known/aleph.json' ? { names: {}, instance: second.domain } : json)

    expect(await resolved(`${front.origin}/@bea-static/${id}`)).toEqual({
      ok: true,
      reference: { domain: second.domain, author: bea.author, id },
      name: 'Garden plans',
      own: null,
    })
  })

  it('refuses an instance on this computer that a public domain names', async () => {
    const bea = await publishAs(second, { handle: 'bea-local', name: 'Bea Costa', rows: [{ content: 'Garden plans' }] })
    front.tamper = (path, json) => (path === '/.well-known/aleph.json' ? { names: {}, instance: second.domain } : json)

    const answer = await resolved(`https://pub.example/@bea-local/${bea.ids[0] ?? ''}`, { 'pub.example': front.origin })

    expect(answer).toEqual({ ok: false, failure: 'not-instance', domain: 'pub.example', handle: 'bea-local' })
    expect(mayFollow('pub.example', '10.0.0.2:4400')).toBe(false)
    expect(mayFollow('pub.example', 'aleph.example')).toBe(true)
    expect(mayFollow('localhost:4400', 'localhost:4401')).toBe(true)
  })

  it('follows a released author to the new place their signed release names, and stops at a release that names none', async () => {
    const rui = await publishAs(first, { handle: 'rui-moves', name: 'Rui Matos', rows: [readingListRows()] })
    await rui.leave(second.domain)
    await publishAs(second, { handle: 'rui', name: 'Rui Matos', rows: [readingListRows()], keys: rui.keys })
    const moved = { domain: second.domain, author: rui.author, id: LIST }
    const lia = await publishAs(first, { handle: 'lia-leaves', name: 'Lia Reis', rows: [{ content: 'Garden plans' }] })
    await lia.leave()

    expect(await resolved(rui.address(LIST))).toMatchObject({ ok: true, reference: moved })
    expect(await resolved(referenceAddress({ ...moved, domain: front.domain }))).toMatchObject({ ok: true, reference: moved })
    expect(await resolved(lia.address(lia.ids[0] ?? ''))).toMatchObject({ ok: false, failure: 'left', handle: 'lia-leaves' })
  })

  it('refuses a node signed by a computer its owner removed, which an instance still serves, as removed', async () => {
    const lia = await publishAs(first, { handle: 'lia-removes', name: 'Lia Reis', rows: [{ content: 'Garden plans' }] })
    const id = lia.ids[0] ?? ''
    const path = `/v1/blocks/${lia.author}/${id}`
    let served: unknown = null
    front.tamper = (asked, json) => {
      if (asked === path) served = json
      return json
    }
    expect(await resolved(lia.address(id))).toMatchObject({ ok: true })
    await lia.removeDevice()
    // The scratch instance now holds the node back, so the proxy answers with what it served before the removal.
    front.tamper = null
    front.replay.set(path, { status: 200, json: served })

    expect(await resolved(lia.address(id))).toEqual({ ok: false, failure: 'removed', domain: front.domain, handle: 'lia-removes' })
  })

  it('names a node with a hostile name on one line of 200 characters, and refuses a node of a megabyte', async () => {
    const marlow = await publishHostile(first)
    const big = await publishAs(first, { handle: 'big-name', name: 'Bea Costa', rows: [{ content: 'a'.repeat(1_000_000) }] })

    const hostile = await resolved(marlow.address(marlow.nodes.name))
    const megabyte = await resolved(big.address(big.ids[0] ?? ''))

    if (!hostile.ok) throw new Error(`the hostile name answered ${hostile.failure}`)
    expect(Array.from(hostile.name)).toHaveLength(201)
    expect(hostile.name.endsWith('…')).toBe(true)
    expect(hostile.name).not.toMatch(/[\n\u202e]/u)
    expect(megabyte).toMatchObject({ ok: false, failure: 'too-large' })
  }, 30_000)
})

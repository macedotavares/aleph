// One link for a node's whole life (docs/plans/network-2-links.md, 2b), over a running instance: the
// twelve checks of docs/plans/network/probes/one-link.mjs, which first showed the design against a
// server of its own. Whoever opens the link here does what the page's script will, from the address
// and the part after the `#`. Every name and row is invented.

import { Buffer } from 'node:buffer'
import {
  canonicalJson,
  packLinkRelease,
  publishedBlock,
  sealLinkRelease,
  isRoomOf,
  linkKeysOf,
  linkPartOf,
  makeLinkJoin,
  makeNodeAudience,
  makeRoomOpen,
  nodeLinkOf,
  openLinkBox,
  rosterOf,
} from '@aleph/identity'
import { INSTANCE_ROUTES, instanceClient } from '@aleph/shared/instance-api'
import { parseLinkPart, type LinkAnswer, type LinkJoin } from '@aleph/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { claimOf } from './test-support/documents.js'
import { day, startTestInstance } from './test-support/instance.js'
import { answerOf, freshKey, keepOf, linkPath, NODE_ID, rowsIn, sealedRows } from './test-support/links.js'
import { ana, bookshops, cai, caiLaptop } from './test-support/parties.js'

let instance: Awaited<ReturnType<typeof startTestInstance>>
/** Every request the owner's computer and the reader sent, its address and its body. */
const sent: string[] = []
let turn = 0
/** The text after the `#`, made once, when the node is first shared. */
const part = linkPartOf(bookshops.seed, 1)

const client = () =>
  instanceClient({
    origin: instance.origin,
    fetch: (url, init) => {
      sent.push(`${url instanceof Request ? url.url : String(url)} ${typeof init?.body === 'string' ? init.body : ''}`)
      return fetch(url, init)
    },
  })

/** The owner's word on what the link opens, in a turn of its own. */
async function setLink(what: Parameters<typeof answerOf>[0], sealed?: Uint8Array): Promise<void> {
  turn += 1
  const body = keepOf(answerOf(what, { turn }), sealed === undefined ? {} : { sealed })
  expect(await client().keepLink({ params: linkPath, body })).toMatchObject({ ok: true, value: { result: 'stored' } })
}

/** What someone with the link's address, and with the part after the `#` unless it is null, gets from it. */
async function visit(after: string | null = part): Promise<{ key: Uint8Array | null; answer: LinkAnswer; rows: string[] | null } | 'closed'> {
  const found = await client().readLink({ params: linkPath })
  if (!found.ok) {
    expect(found.code).toBe('not-found')
    return 'closed'
  }
  const { open, answer } = found.value
  const given = after === null ? null : parseLinkPart(after)
  if (given === null) return { key: null, answer, rows: null }
  expect(isRoomOf(given, open.issuer)).toBe(true)
  const keys = linkKeysOf(given.secret, open.issuer)
  if (answer.opens !== 'release') return { key: answer.opens === 'live' ? openLinkBox(keys.live, answer.box) : null, answer, rows: null }
  const key = openLinkBox(keys.release, answer.box)
  const release = await client().readLinkRelease({ params: linkPath })
  return { key, answer, rows: key === null || !release.ok ? null : rowsIn(key, new Uint8Array(Buffer.from(release.value.sealed, 'base64'))) }
}

beforeAll(async () => {
  instance = await startTestInstance()
  expect((await client().claimHandle({ params: { name: 'ana' }, body: claimOf('ana') })).ok).toBe(true)
})
afterAll(async () => {
  await instance.close()
})

describe('one link for a node’s whole life', () => {
  const draft = freshKey()
  const releaseKey = freshKey()
  let kept: Uint8Array | null = null

  it('for named people only, shows nothing', async () => {
    await setLink('nothing')
    expect(await visit()).toBe('closed')
  })

  it('for anyone with it to view, opens the released version, by a key that opens no live draft', async () => {
    const release = sealedRows(releaseKey, 3, 'Released row')
    await setLink({ release, key: releaseKey }, release)
    const seen = await visit()
    if (seen === 'closed' || seen.key === null) throw new Error('the link opened nothing')
    expect(seen.rows?.[0]).toMatch(/^Released row 1/)
    expect(rowsIn(seen.key, sealedRows(draft, 3, 'Live row'))).toBeNull()
  })

  it('without the part after the #, opens nothing', async () => {
    expect(await visit(null)).toMatchObject({ key: null, rows: null })
  })

  it('for anyone with it to edit, opens the live node', async () => {
    await setLink({ live: draft })
    const seen = await visit()
    kept = seen === 'closed' ? null : seen.key
    expect(kept === null ? null : rowsIn(kept, sealedRows(draft, 3, 'Live row'))?.[0]).toMatch(/^Live row 1/)
  })

  it('lets someone join with a key of their own and nobody online, and refuses a join signed without the link', () => {
    const link = nodeLinkOf(bookshops.seed, 1)
    const open = makeRoomOpen(bookshops.seed, { owner: ana.key, node: NODE_ID, at: day(9) })
    const audience = makeNodeAudience(bookshops.seed, { opens: { audience: 'link-edit', link }, turn: 1, after: 0, keeps: [], seq: 1, at: day(10) })
    const secret = parseLinkPart(part)?.secret ?? freshKey()
    const joinWith = (seed: Uint8Array): LinkJoin => makeLinkJoin({ room: bookshops.key, turn: 1, at: day(11) }, seed, caiLaptop.seed, caiLaptop.proof)
    const members = (join: LinkJoin) => rosterOf(bookshops.key, [open, audience, join], { removals: [] })?.members.map(({ person }) => person)
    expect(members(joinWith(linkKeysOf(secret, bookshops.key).seed))).toEqual([ana.key, cai.key])
    expect(members(joinWith(freshKey()))).toEqual([ana.key])
  })

  it('turned off again, shows nothing, and a key kept from before opens nothing written after', async () => {
    await setLink('nothing')
    expect(await visit()).toBe('closed')
    expect(kept === null ? undefined : rowsIn(kept, sealedRows(freshKey(), 3, 'Later row'))).toBeNull()
  })

  it.each([1_000, 10_000])('opens a release of %i rows', async (rows) => {
    const release = sealedRows(releaseKey, rows, 'Released row')
    await setLink({ release, key: releaseKey }, release)
    const seen = await visit()
    expect(seen === 'closed' ? 0 : seen.rows?.length).toBe(rows)
  })

  it('has a release no public route takes, whole or a block at a time', async () => {
    const block = publishedBlock({ id: NODE_ID, author: ana.key, content: 'Book shops', createdAt: day(11), updatedAt: day(11), publishedAt: day(11) })
    const release = { v: 1, number: 1, released_at: block.published_at, blocks: [block] }
    const packed = await packLinkRelease(release, [canonicalJson(block)])
    const made = sealLinkRelease(packed)
    await setLink({ release: made.sealed, key: made.key }, made.sealed)
    const sealed = Buffer.from(made.sealed).toString('base64')
    const bodies = [release, block, { block }, { publish: [block] }, { publish: [{ block }] }, { publish: release.blocks, releases: [release] }, { sealed }]
    const writes = Object.entries(INSTANCE_ROUTES).filter(([name, route]) => 'body' in route && name !== 'keepLink')
    expect(writes.map(([name]) => name)).toContain('writeBlocks')
    const names: Record<string, string> = { person: ana.key, author: ana.key, from: cai.key, name: 'ana', id: NODE_ID, node: NODE_ID }
    for (const [name, { method, path }] of writes) {
      const address = path.replace(/\{(\w+)\}/g, (_all, part: string) => names[part] ?? bookshops.key)
      for (const body of bodies) {
        const answer = await fetch(`${instance.origin}${address}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        expect(answer.status, `${name} took ${Object.keys(body).join(', ')}`).toBeGreaterThanOrEqual(400)
      }
    }
    expect(await client().readBlock({ params: { author: ana.key, id: NODE_ID } })).toMatchObject({ ok: false, code: 'not-found' })
  })

  it('never sent the instance the link’s secret', () => {
    const secret = Buffer.from(parseLinkPart(part)?.secret ?? [])
    expect(secret).toHaveLength(32)
    const all = `${sent.join('\n')}\n${instance.lines.join('\n')}`
    expect(sent.length).toBeGreaterThan(10)
    for (const form of [part, secret.toString('base64url'), secret.toString('base64').slice(0, 42), secret.toString('hex')]) expect(all).not.toContain(form)
  })
})

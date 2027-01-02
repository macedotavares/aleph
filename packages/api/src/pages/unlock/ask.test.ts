// What the page of a private link makes of what an instance answers, asked of a running one.
// Every name and every row is invented.

import { linkPartOf, packLinkRelease, sealLinkRelease, canonicalJson, publishedBlock } from '@aleph/identity'
import { parseLinkPart, type LinkPart } from '@aleph/shared'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { claimOf } from '../../test-support/documents.js'
import { day, startTestInstance } from '../../test-support/instance.js'
import { answerOf, freshKey, keepOf, linkPath, NODE_ID } from '../../test-support/links.js'
import { ana, bookshops, cai } from '../../test-support/parties.js'
import { openLink, type Seen } from './ask.js'

let instance: Awaited<ReturnType<typeof startTestInstance>>
const sent: string[] = []
let turn = 0
const realFetch = globalThis.fetch

const partOf = (number = 1, seed = bookshops.seed): LinkPart => {
  const part = parseLinkPart(linkPartOf(seed, number))
  if (part === null) throw new Error('the link has no part')
  return part
}

/** What a browser remembers, which starts with nothing. */
function memory(): Seen & { held: Map<string, readonly [number, number]> } {
  const held = new Map<string, readonly [number, number]>()
  return { held, read: (room) => held.get(room) ?? null, write: (room, standing) => void held.set(room, standing) }
}

/** Opens the node's link as the page does, from the address it is served at. */
const open = (over: Partial<Parameters<typeof openLink>[0]> = {}) => openLink({ part: partOf(), ...linkPath, seen: memory(), ...over })

/** Ana's computer keeps what the link opens, in a turn of its own. */
async function keep(what: Parameters<typeof answerOf>[0], sealed?: Uint8Array, number = 1): Promise<void> {
  turn += 1
  const answer = await instance.client.keepLink({ params: linkPath, body: keepOf(answerOf(what, { turn, number }), sealed === undefined ? {} : { sealed }) })
  expect(answer).toMatchObject({ ok: true })
}

/** A release of the node with one row, whose text is `row`, sealed for the link `number`. Its number is the turn it is kept in. */
async function keepRelease(row: string, number = 1): Promise<void> {
  const block = (id: string, content: string, children: string[] = []) =>
    canonicalJson(publishedBlock({ id, author: ana.key, content, createdAt: day(1), updatedAt: day(1), publishedAt: day(12), children }))
  const packed = await packLinkRelease({ number: turn + 1, released_at: '2026-12-12T10:00:00Z' }, [block(NODE_ID, 'Trip plan', ['row']), block('row', row)])
  const { sealed, key } = sealLinkRelease(packed)
  await keep({ release: sealed, key }, sealed, number)
}

const contents = (opened: Awaited<ReturnType<typeof open>>): unknown => (opened.is === 'release' ? opened.release.blocks.map(({ content }) => content) : opened)

/** Answers the page's requests with `change` of what the instance says. */
const changed = (change: (url: string, body: unknown) => unknown): void => {
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const response = await realFetch(`${instance.origin}${path}`, init)
    return Response.json(change(path, await response.json()), { status: response.status })
  })
}

beforeAll(async () => {
  instance = await startTestInstance()
  expect((await instance.client.claimHandle({ params: { name: 'ana' }, body: claimOf('ana') })).ok).toBe(true)
  await startAsking()
})
const startAsking = async (): Promise<void> => {
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
    sent.push(path)
    return realFetch(path.startsWith('/') ? `${instance.origin}${path}` : path, init)
  })
  await Promise.resolve()
}
afterEach(startAsking)
afterAll(async () => {
  vi.unstubAllGlobals()
  await instance.close()
})

describe('a private link opened by its page', () => {
  it('for a node nobody shared by a link, and for one closed, says the same', async () => {
    expect(await open()).toEqual({ is: 'named' })
    await keep('nothing')
    expect(await open()).toEqual({ is: 'named' })
  })

  it('opens the release, and asks for two things whose addresses hold nothing of the secret', async () => {
    await keepRelease('Book the ferry')
    sent.length = 0
    expect(contents(await open())).toEqual(['Trip plan', 'Book the ferry'])
    const path = `/v1/people/${ana.key}/links/${NODE_ID}`
    expect(sent).toEqual([path, `${path}/release`])
  })

  it('tells an old link that it was reset, and opens the new one', async () => {
    await keepRelease('Pack the maps', 2)
    expect(await open()).toEqual({ is: 'reset' })
    expect(contents(await open({ part: partOf(2) }))).toEqual(['Trip plan', 'Pack the maps'])
  })

  it('says that a link to edit opens in Aleph, for the link that has its key', async () => {
    await keep({ live: freshKey() })
    expect(await open()).toEqual({ is: 'edit' })
    expect(await open({ part: partOf(2) })).toEqual({ is: 'reset' })
  })

  it('refuses a node that isn’t the link’s own, and one whose documents were changed', async () => {
    expect(await open({ part: partOf(1, cai.seed) })).toEqual({ is: 'refused' })
    changed((_path, body) => ({ ...(body as object), answer: { ...(body as { answer: object }).answer, turn: 99 } }))
    expect(await open()).toEqual({ is: 'refused' })
    changed(() => ({ nothing: 'of the sort' }))
    expect(await open()).toEqual({ is: 'refused' })
  })

  it('refuses an older answer than this browser has seen, and remembers none that fails a check', async () => {
    const seen = memory()
    let early: unknown
    changed((_path, body) => (early = body))
    await open({ seen })
    await startAsking()
    await keepRelease('A later row')
    await open({ seen })
    const furthest = seen.held.get(bookshops.key)
    expect(furthest?.[0]).toBe(turn)
    changed(() => early)
    expect(await open({ seen })).toEqual({ is: 'older' })
    // Someone who opens it for the first time can't tell.
    expect(await open()).toEqual({ is: 'edit' })
    changed((_path, body) => ({ ...(body as object), answer: { ...(body as { answer: object }).answer, turn: 99 } }))
    await open({ seen })
    expect(seen.held.get(bookshops.key)).toEqual(furthest)
  })

  it('asks once more when the release changed between its two questions, and gives up on one that never fits', async () => {
    let first = true
    changed((path, body) => {
      if (!path.endsWith('/release') || !first) return body
      first = false
      return { sealed: 'AAAA' }
    })
    expect(contents(await open())).toEqual(['Trip plan', 'A later row'])
    changed((path, body) => (path.endsWith('/release') ? { sealed: 'AAAA' } : body))
    expect(await open()).toEqual({ is: 'refused' })
    changed((path, body) => (path.endsWith('/release') ? { sealed: 7 } : body))
    expect(await open()).toEqual({ is: 'refused' })
  })

  it('says when the node was taken down, when nothing answers, and when the browser can’t', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ error: { code: 'taken-down', takedown: { taken_down_at: '2026-12-20T10:00:00Z' } } }, { status: 403 })),
    )
    expect(await open()).toEqual({ is: 'taken-down', at: '2026-12-20T10:00:00Z' })
    for (const answer of [
      () => Promise.reject(new TypeError('no connection')),
      () => Promise.resolve(new Response('<html>', { status: 502 })),
      () => Promise.resolve(Response.json({}, { status: 500 })),
    ]) {
      vi.stubGlobal('fetch', answer)
      expect(await open()).toEqual({ is: 'unreachable' })
    }
    vi.stubGlobal('DecompressionStream', undefined)
    expect(await open()).toEqual({ is: 'unsupported' })
  })
})

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { SignedBlock } from '../types/published.js'
import { instanceClient, type InstanceClient, type RouteResult } from './client.js'
import type { COMMON_ERRORS, INSTANCE_ROUTES } from './routes.js'

const ORIGIN = 'https://aleph.example'
const KEY = 'a'.repeat(64)

/** A block that a vector signs, so the client reads one that is well formed. */
const vectors = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../fixtures/signed-block-vectors.json'), 'utf8')) as {
  blocks: Array<{ name: string; signed?: unknown }>
}
const signed = vectors.blocks.find((vector) => vector.name === 'row')?.signed

/** A client whose every request is answered with `status` and `body`, and the `fetch` that saw them. */
function answering(status: number, body: unknown) {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response(text, { status })))
  return { client: instanceClient({ origin: ORIGIN, fetch }), fetch }
}

/** The URL and the options of the one request made. */
function requestOf(fetch: ReturnType<typeof answering>['fetch']) {
  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, init] = fetch.mock.calls[0] ?? []
  return { url, init }
}

const refusalOf = (code: string) => ({ error: { code, message: 'The instance holds something signed later.' } })

describe('what the client sends', () => {
  it('encodes each part of a path once', async () => {
    const { client, fetch } = answering(200, signed)
    await client.readBlock({ params: { author: KEY, id: 'row:2026.12' } })
    const { url, init } = requestOf(fetch)
    expect(url).toBe(`${ORIGIN}/v1/blocks/${KEY}/row%3A2026.12`)
    expect(init?.method).toBe('GET')
    expect(init?.headers).toEqual({ accept: 'application/json' })
    expect(init?.body).toBeUndefined()
  })

  it('leaves out a member of the query that is undefined', async () => {
    const { client, fetch } = answering(200, { blocks: [] })
    // A typed caller can't write `after: undefined`, and one whose values come from elsewhere can hold it.
    await client.listBlocks({ params: { author: KEY }, query: { after: undefined, limit: '10' } as { limit: string } })
    expect(requestOf(fetch).url).toBe(`${ORIGIN}/v1/authors/${KEY}/blocks?limit=10`)
  })

  it('sends a body as JSON and says so', async () => {
    const { client, fetch } = answering(200, { published: ['stored'], unpublished: [] })
    const body = { publish: [signed as SignedBlock] }
    await client.writeBlocks({ body })
    const { url, init } = requestOf(fetch)
    expect(url).toBe(`${ORIGIN}/v1/blocks`)
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({ accept: 'application/json', 'content-type': 'application/json' })
    expect(JSON.parse(init?.body as string)).toEqual(body)
  })
})

describe('what the client answers', () => {
  const read = (client: InstanceClient) => client.readBlock({ params: { author: KEY, id: 'row' } })

  it('gives the value of an answer that fits the schema', async () => {
    const { client } = answering(200, signed)
    await expect(read(client)).resolves.toEqual({ ok: true, value: signed })
  })

  it.each([
    ['another shape', { ok: true }],
    ['no JSON', '<html></html>'],
    ['nothing', ''],
  ])('calls a 200 that holds %s a bad answer', async (_name, body) => {
    const { client } = answering(200, body)
    await expect(read(client)).resolves.toMatchObject({ ok: false, code: 'bad-answer', status: 200 })
  })

  it('calls a refusal of another shape a bad answer, with its status', async () => {
    const { client } = answering(502, 'Bad gateway')
    await expect(read(client)).resolves.toMatchObject({ ok: false, code: 'bad-answer', status: 502 })
  })

  // An Aleph talks to instances that different people run at different versions, so what an older one leaves out is no fault.
  describe('what an instance says of itself', () => {
    const older = { block_bytes: 1_048_576, request_bytes: 8_388_608, blocks_per_author: 100_000, bytes_per_author: 536_870_912 }
    const before = { ...older, names_per_author: 5, items_per_write: 1000, removals_per_person: 100 }
    const inbox = { invitation_bytes: 12_288, invitations_per_inbox: 200, invitations_per_sender: 100 }
    const told = (limits: object) => ({ protocol: 1, domain: 'aleph.example', registration: 'listed', limits, source: 'https://example.org/source' })

    it('is read from an instance of before the inbox, which tells none of the inbox’s three limits', async () => {
      const answer = await answering(200, told(before)).client.instance({})
      expect(answer).toEqual({ ok: true, value: told(before) })
      expect(answer.ok && answer.value.limits.invitations_per_inbox).toBeUndefined()
    })

    it('is read with the three from an instance that has an inbox', async () => {
      await expect(answering(200, told({ ...before, ...inbox })).client.instance({})).resolves.toEqual({ ok: true, value: told({ ...before, ...inbox }) })
    })

    it('is a bad answer when one of the three is no count, or a limit of the first instances is missing', async () => {
      for (const limits of [{ ...before, ...inbox, invitation_bytes: 'many' }, { ...before, invitations_per_inbox: null }, older]) {
        await expect(answering(200, told(limits)).client.instance({})).resolves.toMatchObject({ ok: false, code: 'bad-answer' })
      }
    })
  })

  it('gives the code, the message and the status of a refusal', async () => {
    const { client } = answering(409, refusalOf('stale'))
    await expect(read(client)).resolves.toEqual({
      ok: false,
      code: 'stale',
      message: 'The instance holds something signed later.',
      status: 409,
      error: refusalOf('stale').error,
    })
  })

  const unreachable = { ok: false, code: 'unreachable', status: 0 }

  it('calls a fetch that throws unreachable', async () => {
    const client = instanceClient({ origin: ORIGIN, fetch: () => Promise.reject(new TypeError('fetch failed')) })
    await expect(read(client)).resolves.toMatchObject(unreachable)
  })

  it('calls an answer that stops half way unreachable', async () => {
    const cut = new ReadableStream({
      start(controller) {
        controller.error(new TypeError('terminated'))
      },
    })
    const client = instanceClient({ origin: ORIGIN, fetch: () => Promise.resolve(new Response(cut)) })
    await expect(read(client)).resolves.toMatchObject(unreachable)
  })

  it('gives a call up when its signal aborts, as unreachable', async () => {
    // As `fetch` does: the promise settles only when the signal aborts.
    const waiting = vi.fn<typeof globalThis.fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }),
    )
    const controller = new AbortController()
    const client = instanceClient({ origin: ORIGIN, fetch: waiting })
    const result = client.readBlock({ params: { author: KEY, id: 'row' }, signal: controller.signal })
    controller.abort()
    await expect(result).resolves.toMatchObject(unreachable)
  })
})

// Checked by `pnpm typecheck`: vitest runs these lines without reading a type.
describe("the client's types", () => {
  it('give each route its input, its answer and its codes', async () => {
    const { client } = answering(200, signed)
    const result = await client.readBlock({ params: { author: KEY, id: 'row' } })
    const block: SignedBlock | undefined = result.ok ? result.value : undefined
    expect(block).toEqual(signed)
    // @ts-expect-error -- writeBlocks takes a body
    await client.writeBlocks({})
    type Codes<R> = Extract<RouteResult<R>, { ok: false }>['code']
    expectTypeOf<Codes<typeof INSTANCE_ROUTES.health>>().toEqualTypeOf<(typeof COMMON_ERRORS)[number] | 'unreachable' | 'bad-answer'>()
  })
})

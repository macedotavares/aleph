// The client of one instance, held to what a request may do (the N4 plan's
// D17): a signed document reaches the host the person named and no other, and
// no answer can hold the app or fill its memory. The `fetch` is the caller's,
// Electron's `net.fetch` in the app. The client also carries the domain it
// reaches, and a read of the protocol an instance speaks that no schema holds.

import { originOf, type BlockListAnswer, type PublicKeyHex } from '@aleph/shared'
import { instanceClient, type InstanceClient } from '@aleph/shared/instance-api'

/** How long a request has, its answer's last byte included. */
const TIMEOUT_MS = 15_000
/** The most of an answer that is read. */
const MOST_ANSWER_BYTES = 16 * 1024 * 1024

/** What `bodyOf` throws for an answer past the most a reader takes. */
export class AnswerTooLarge extends Error {}

/** The bytes of `response`, or an `AnswerTooLarge` as soon as they pass `most`. */
export async function bodyOf(response: Response, most = MOST_ANSWER_BYTES): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = []
  let size = 0
  const reader = response.body?.getReader()
  for (let read = await reader?.read(); read?.done === false; read = await reader?.read()) {
    size += read.value.byteLength
    if (size > most) {
      // The rest is never read.
      await reader?.cancel()
      throw new AnswerTooLarge(`The instance's answer is larger than ${String(most)} bytes.`)
    }
    parts.push(read.value)
  }
  const whole = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.byteLength
  }
  return whole
}

/** `send` with no redirect, no cookie, a time limit and a limit on the answer. What it refuses, it throws. */
function guarded(send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const limit = AbortSignal.timeout(TIMEOUT_MS)
    const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit
    const response = await send(input, { ...init, redirect: 'error', credentials: 'omit', signal })
    const body = await bodyOf(response)
    // An empty body goes as none, since a status such as 204 takes no other.
    const tag = response.headers.get('etag')
    return new Response(body.byteLength === 0 ? null : body, { status: response.status, ...(tag === null ? {} : { headers: { etag: tag } }) })
  }
}

/** The client of one instance, with the domain it reaches and a second read of the protocol it speaks. */
export type PublishClient = InstanceClient & {
  /** The domain the person named, which every request reaches. */
  readonly domain: string
  /**
   * The `protocol` that `/v1/instance` answers when it is an integer, else null,
   * read with no schema through the same guarded `fetch`. The client's own read
   * holds `protocol` to 1, so an instance that speaks a later one answers
   * `bad-answer` there, and this read tells it from an address that is no
   * instance (the N4 plan's §4.7).
   */
  protocol(): Promise<number | null>
  /**
   * The first `limit` of `author`'s blocks, asked for only if they changed since the answer `tag` names: a list still as
   * it was costs the instance no body. Null when the instance doesn't answer.
   */
  listChanged(author: PublicKeyHex, limit: number, tag: string | null): Promise<ChangedList | 'same' | null>
}

/** A page of an author's blocks, with the name to ask about it by; null from an instance that gives none. */
interface ChangedList {
  tag: string | null
  blocks: BlockListAnswer['blocks']
}

/** The `protocol` member of an answer's text, when it is an integer. */
function protocolIn(text: string): number | null {
  try {
    const value = (JSON.parse(text) as { protocol?: unknown } | null)?.protocol
    return typeof value === 'number' && Number.isInteger(value) ? value : null
  } catch {
    // why: an answer that is no JSON names no protocol, which the caller reads as no instance.
    return null
  }
}

/** A client of the instance of `domain`. A request it refuses reads as `unreachable`. */
export function clientFor(domain: string, send: typeof fetch): PublishClient {
  const origin = originOf(domain)
  const fetchGuarded = guarded(send)
  return {
    ...instanceClient({ origin, fetch: fetchGuarded }),
    domain,
    async listChanged(author, limit, tag) {
      let status = 0
      let next: string | null = null
      const asking = instanceClient({
        origin,
        fetch: async (input, init) => {
          const headers = new Headers(init?.headers)
          if (tag !== null) headers.set('if-none-match', tag)
          const answer = await fetchGuarded(input, { ...init, headers })
          status = answer.status
          next = answer.headers.get('etag')
          return answer
        },
      })
      const page = await asking.listBlocks({ params: { author }, query: { limit: String(limit) } })
      if (status === 304) return 'same'
      return page.ok ? { tag: next, blocks: page.value.blocks } : null
    },
    async protocol(): Promise<number | null> {
      try {
        const answer = await fetchGuarded(new URL('/v1/instance', origin).href, { headers: { accept: 'application/json' } })
        return protocolIn(await answer.text())
      } catch {
        // why: an instance that went away between the two reads names no protocol, which the caller reads as no instance.
        return null
      }
    },
  }
}

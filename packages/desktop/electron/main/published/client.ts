// The client of one instance, held to what a request may do (the N4 plan's
// D17): a signed document reaches the host the person named and no other, and
// no answer can hold the app or fill its memory. The `fetch` is the caller's,
// Electron's `net.fetch` in the app. The client also carries the domain it
// reaches, and a read of the protocol an instance speaks that no schema holds.

import { originOf } from '@aleph/shared'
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
function guarded(send: typeof fetch, timeoutMs: number): typeof fetch {
  return async (input, init) => {
    const limit = AbortSignal.timeout(timeoutMs)
    const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit
    const response = await send(input, { ...init, redirect: 'error', credentials: 'omit', signal })
    const body = await bodyOf(response)
    // An empty body goes as none, since a status such as 204 takes no other.
    return new Response(body.byteLength === 0 ? null : body, { status: response.status })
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

/**
 * A client of the instance of `domain`. A request it refuses reads as `unreachable`, and so does one with no answer
 * after `timeoutMs`: 15 seconds, unless the caller holds a request open on purpose, as a wait for an inbox's change is.
 */
export function clientFor(domain: string, send: typeof fetch, { timeoutMs = TIMEOUT_MS }: { timeoutMs?: number } = {}): PublishClient {
  const origin = originOf(domain)
  const fetchGuarded = guarded(send, timeoutMs)
  return {
    ...instanceClient({ origin, fetch: fetchGuarded }),
    domain,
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

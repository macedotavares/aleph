// The client of one instance, held to what a request may do (the N4 plan's
// D17): a signed document reaches the host the person named and no other, and
// no answer can hold the app or fill its memory. The `fetch` is the caller's,
// Electron's `net.fetch` in the app.

import { instanceClient, type InstanceClient } from '@aleph/shared/instance-api'
import { originOf } from './config.js'

/** How long a request has, its answer's last byte included. */
const TIMEOUT_MS = 15_000
/** The most of an answer that is read. */
const MOST_ANSWER_BYTES = 16 * 1024 * 1024

/** The bytes of `response`, or an error as soon as they pass `MOST_ANSWER_BYTES`. */
async function bodyOf(response: Response): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = []
  let size = 0
  const reader = response.body?.getReader()
  for (let read = await reader?.read(); read?.done === false; read = await reader?.read()) {
    size += read.value.byteLength
    if (size > MOST_ANSWER_BYTES) {
      // The rest is never read.
      await reader?.cancel()
      throw new Error("The instance's answer is larger than 16 MiB.")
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
    return new Response(body.byteLength === 0 ? null : body, { status: response.status })
  }
}

/** A client of the instance of `domain`. A request it refuses reads as `unreachable`. */
export function clientFor(domain: string, send: typeof fetch): InstanceClient {
  return instanceClient({ origin: originOf(domain), fetch: guarded(send) })
}

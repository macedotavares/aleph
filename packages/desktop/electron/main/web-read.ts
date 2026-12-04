// A page or a picture read from the web for a window (a link's preview, a
// site's icon): its body up to a size, within a time, or nothing. One reader
// for both, so a limit and a timeout mean the same in each.

import { net } from 'electron'

const TIMEOUT_MS = 6000

/** A body read: its bytes, its content type as the site sent it, and the address a redirect led to. */
export interface WebBody {
  bytes: Buffer
  type: string
  url: string
}

/**
 * The body of `url`, up to `limit` bytes. Null for a page that can't be
 * reached, sends no body, or is larger than `limit`; `signIn` for one that
 * asks you to sign in first (401 or 403).
 */
export async function readWebBody(url: string, limit: number, accept: string): Promise<WebBody | 'signIn' | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => {
    controller.abort()
  }, TIMEOUT_MS)
  try {
    const res = await net.fetch(url, { signal: controller.signal, headers: { Accept: accept }, redirect: 'follow' })
    if (res.status === 401 || res.status === 403) return 'signIn'
    if (!res.ok || res.body === null) return null
    const reader = (res.body as ReadableStream<Uint8Array>).getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
    return { bytes: Buffer.concat(chunks), type: res.headers.get('content-type') ?? '', url: res.url || url }
  } catch {
    // why: a page that can't be reached (offline, timed out, refused) has nothing to show.
    return null
  } finally {
    clearTimeout(timer)
  }
}

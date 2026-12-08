// A page or a picture read from the web for a window (a link's preview, a
// site's icon, a kept page's stylesheets and pictures): its body up to a
// size, within a time, or nothing. One reader for all, so a limit and a
// timeout mean the same in each.

import { net } from 'electron'

const TIMEOUT_MS = 6000

/** Whether a dotted IPv4 address is loopback, link-local, private or unspecified. */
function isLocalV4(a: number, b: number): boolean {
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

/** Whether an IPv6 host is loopback, unspecified, unique-local fc00::/7 or link-local fe80::/10, or holds a local IPv4. */
function isLocalV6(h: string): boolean {
  const mapped = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(h)
  if (mapped?.[1] !== undefined) return isLocalHost(mapped[1])
  if (mapped !== null) {
    const hi = parseInt(mapped[2] ?? '0', 16)
    return isLocalV4(hi >> 8, hi & 255)
  }
  return h === '::1' || h === '::' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)
}

/** Whether `host` (a URL's hostname) is this computer or on a private or link-local network. */
function isLocalHost(host: string): boolean {
  const h = host
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
    .replace(/\.$/, '')
  if (h === 'localhost' || h.endsWith('.localhost')) return true
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h)
  if (v4 !== null) return isLocalV4(Number(v4[1]), Number(v4[2]))
  return h.includes(':') && isLocalV6(h)
}

/**
 * The address a page names for a picture (its `og:image`, an icon link),
 * resolved against the page's: null unless it is http or https and its host
 * is no loopback, link-local or private-network one. Electron's fetch reads
 * `file:` addresses, so a page would otherwise choose what Aleph reads. A
 * picture on the page's own host is allowed, since the page itself was
 * reached there.
 */
export function pageNamedAddress(named: string, page: string): string | null {
  try {
    const url = new URL(named, page)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (isLocalHost(url.hostname) && url.hostname !== new URL(page).hostname) return null
    return url.toString()
  } catch {
    // why: an address that won't parse names nothing.
    return null
  }
}

/** A body read: its bytes, its content type as the site sent it, and the address a redirect led to. */
export interface WebBody {
  bytes: Buffer
  type: string
  url: string
}

/**
 * The body of `url`, up to `limit` bytes, within `timeoutMs`. Null for a
 * page that can't be reached, sends no body, or is larger than `limit`;
 * `signIn` for one that asks you to sign in first (401 or 403).
 */
export async function readWebBody(url: string, limit: number, accept: string, timeoutMs = TIMEOUT_MS): Promise<WebBody | 'signIn' | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => {
    controller.abort()
  }, timeoutMs)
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

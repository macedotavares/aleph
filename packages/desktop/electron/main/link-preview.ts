// Web embeds (MD3, docs/plans/media-figures.md): a link's preview, shown
// only for a site the person said yes to. A video site is its player, which
// the renderer frames; any other page is read for its title, description
// and image, the image fetched here too and handed over as a data URL, so
// the renderer reaches no site itself. Kept for the session.
//
// Before the site is asked, its page is read, so the question comes only
// with something to show (your answer, 2026-10-16), unless Settings ›
// Previews turns that off; then nothing is fetched before a yes. A site said
// no to is never read. The answers are the open workspace's, from its
// settings as the main process keeps them (`workspace-settings.ts`).

import { net } from 'electron'
import { playerUrlOf, previewSiteOf, type LinkPreview, type PreviewSettings } from '@aleph/shared'

const PAGE_LIMIT = 1_000_000
const IMAGE_LIMIT = 2_000_000
const TIMEOUT_MS = 6000

const cache = new Map<string, Promise<LinkPreview | null>>()

/**
 * A sign-in page standing for the page you linked (Drive's sends you to
 * Google's): its title says sign in or log in, and it asks for a password
 * or an address. Electron's fetch says nothing of where a redirect led, so
 * the page itself is read.
 */
const SIGN_IN_TITLE = /\b(sign[ -]?in|log[ -]?in)\b/i
const SIGN_IN_FIELD = /<input[^>]+type=["']?(password|email)\b/i

/** The body of `url`, up to `limit` bytes, or null; or `signIn` for a page behind a sign-in. */
async function fetchBytes(url: string, limit: number, accept: string): Promise<{ bytes: Buffer; type: string } | 'signIn' | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await net.fetch(url, { signal: controller.signal, headers: { Accept: accept }, redirect: 'follow' })
    if (res.status === 401 || res.status === 403) return 'signIn'
    if (!res.ok || res.body === null) return null
    const reader = res.body.getReader()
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
    return { bytes: Buffer.concat(chunks), type: res.headers.get('content-type') ?? '' }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

/** A page's meta tags: `og:*`, `twitter:*`, `description`, by name. */
function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase()
    const value = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1]
    if (key !== undefined && value !== undefined && !out.has(key)) out.set(key, decodeEntities(value).trim())
  }
  return out
}

async function read(url: string, site: string): Promise<LinkPreview | null> {
  // A video site's player needs nothing read here: it loads in its frame.
  const player = playerUrlOf(url)
  if (player !== null) return { url, site, player, title: null, description: null, image: null, siteName: null }
  const page = await fetchBytes(url, PAGE_LIMIT, 'text/html,application/xhtml+xml')
  // Behind a sign-in (your answer of 2026-11-17): a plain card, the site and
  // the address, read without your account.
  const plain = { url, site, player: null, title: null, description: null, image: null, siteName: null }
  if (page === 'signIn') return plain
  const html = page !== null && /html/i.test(page.type) ? page.bytes.toString('utf8') : ''
  const meta = metaTags(html)
  const titleTag = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]
  if (titleTag !== undefined && SIGN_IN_TITLE.test(titleTag) && SIGN_IN_FIELD.test(html)) return plain
  const title = meta.get('og:title') ?? meta.get('twitter:title') ?? (titleTag !== undefined ? decodeEntities(titleTag).trim() : null)
  const description = meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description') ?? null
  if (!title && !description) return null
  let image: string | null = null
  const imageUrl = meta.get('og:image') ?? meta.get('twitter:image') ?? null
  if (imageUrl !== null) {
    try {
      const got = await fetchBytes(new URL(imageUrl, url).toString(), IMAGE_LIMIT, 'image/*')
      if (got !== null && got !== 'signIn' && /^image\//i.test(got.type)) image = `data:${got.type.split(';')[0]};base64,${got.bytes.toString('base64')}`
    } catch {
      image = null
    }
  }
  return {
    url,
    site,
    player: null,
    title: title || null,
    description: description || null,
    image,
    siteName: meta.get('og:site_name') ?? null,
  }
}

/** The read of `url`, once for the session; a page with nothing to show is read again next time. */
function cachedRead(url: string, site: string): Promise<LinkPreview | null> {
  let known = cache.get(url)
  if (known === undefined) {
    known = read(url, site)
    known.then(p => {
      if (p === null) cache.delete(url)
    })
    cache.set(url, known)
  }
  return known
}

/** Forgets the read of `url`, so its next preview reads the page again: a card put back on its row. */
export function forgetLinkPreview(url: string): void {
  cache.delete(url)
}

/** The preview of `url`, or null: none for a site not said yes to. */
export function linkPreview(previews: PreviewSettings | null, url: string): Promise<LinkPreview | null> {
  const site = previewSiteOf(url)
  if (site === null || previews?.sites[site] !== true) return Promise.resolve(null)
  return cachedRead(url, site)
}

/**
 * Whether to ask about `url`'s site: when its page has something to show,
 * read first; or at once, when pages aren't read before a yes. Never for a
 * site already answered.
 */
export async function linkOffer(previews: PreviewSettings | null, url: string): Promise<boolean> {
  const site = previewSiteOf(url)
  if (site === null) return false
  if (previews !== null && Object.hasOwn(previews.sites, site)) return false
  if (previews?.readAhead === false) return true
  return (await cachedRead(url, site)) !== null
}

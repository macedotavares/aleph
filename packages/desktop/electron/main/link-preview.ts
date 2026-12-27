// Web embeds (MD3, docs/plans/media-figures.md): a link's preview, read
// when a window asks for it: for a card you showed from the link's toolbar,
// or one added as the link landed while Settings › Previews adds them
// (docs/plans/web-link-pill.md, your words of 2026-11-17). A video site is
// its player, which the renderer frames; any other page is read for its
// title, description and image, the image fetched here too and handed over
// as a data URL, so the renderer reaches no site itself. Kept for the
// session.

import { parseReferenceAddress, playerUrlOf, previewSiteOf, type LinkPreview } from '@aleph/shared'
import { pageNamedAddress, readWebBody } from './web-read.js'

const PAGE_LIMIT = 1_000_000
const IMAGE_LIMIT = 2_000_000

const cache = new Map<string, Promise<LinkPreview | null>>()

/**
 * A sign-in page standing for the page you linked (Drive's sends you to
 * Google's): its title says sign in or log in, and it asks for a password
 * or an address. Electron's fetch says nothing of where a redirect led, so
 * the page itself is read.
 */
const SIGN_IN_TITLE = /\b(sign[ -]?in|log[ -]?in)\b/i
const SIGN_IN_FIELD = /<input[^>]+type=["']?(password|email)\b/i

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

/** The image a page names, as a data URL, or null: left out when its address is no public web one (`pageNamedAddress`) or can't be read. */
async function readImage(named: string | null, page: string): Promise<string | null> {
  const address = named === null ? null : pageNamedAddress(named, page)
  if (address === null || isReference(address)) return null
  try {
    const got = await readWebBody(address, IMAGE_LIMIT, 'image/*')
    if (got !== null && got !== 'signIn' && /^image\//i.test(got.type)) return `data:${String(got.type.split(';')[0])};base64,${got.bytes.toString('base64')}`
  } catch {
    // why: an image that can't be fetched leaves the preview without one.
    return null
  }
  return null
}

async function read(url: string, site: string): Promise<LinkPreview | null> {
  // A video site's player needs nothing read here: it loads in its frame.
  const player = playerUrlOf(url)
  if (player !== null) return { url, site, player, title: null, description: null, image: null, siteName: null }
  const page = await readWebBody(url, PAGE_LIMIT, 'text/html,application/xhtml+xml')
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
  const image = await readImage(meta.get('og:image') ?? meta.get('twitter:image') ?? null, url)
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
    known = read(url, site).catch(() => {
      // why: a read that throws (a page's entity past Unicode's last code
      // point) has nothing to show, as a page that can't be reached has;
      // left rejecting, it stayed in the cache for the session, its
      // rejection handled nowhere.
      return null
    })
    void known.then((p) => {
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

/**
 * A reference to another person's node, which a card never fetches: nothing is
 * read from an instance without the reader's yes, and the node itself is its
 * preview (docs/plans/n5-remote-nodes.md, D18). Read as `fetch` would read the
 * address, which trims it.
 */
const isReference = (url: string): boolean => parseReferenceAddress(new URL(url).href) !== null

/**
 * The preview of `url`, or null for an address that is no web page's, a page
 * with nothing to show or a reference, whatever the previews' settings say.
 */
export function linkPreview(url: string): Promise<LinkPreview | null> {
  const site = previewSiteOf(url)
  return site === null || isReference(url) ? Promise.resolve(null) : cachedRead(url, site)
}

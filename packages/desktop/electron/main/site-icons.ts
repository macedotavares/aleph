// A site's icon (docs/plans/web-link-pill.md): drawn before every web link's
// pill of that site, and before its link on the phone. Read only for a site
// a preview has shown from, or, while Settings › Previews adds previews
// automatically, any site not switched off there (`siteIconShows`; rule 11:
// showing a link's preview, or that switch, is what lets a site's words and
// pictures in), never before: until then a pill shows a globe.
//
// The icon is the site's own: the icon links its front page names (`icon`,
// `shortcut icon`, `apple-touch-icon`), the one nearest 64 px first, else
// `/favicon.ico`. A PNG or JPEG is shrunk to 64 px at most and kept as a
// PNG, a few KB; any other kind (an SVG, an ICO) is kept as it came, up to
// 24 KB. Kept by site in app data (`site-icons.json`), so it is read once and
// survives launches; a site with none is asked again next launch.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nativeImage, net } from 'electron'
import { siteIconShows, type PreviewSettings } from '@aleph/shared'

const FILE = 'site-icons.json'
const TIMEOUT_MS = 6000
const PAGE_LIMIT = 1_000_000
const ICON_LIMIT = 300_000
const KEPT_RAW_LIMIT = 24_000
const SIDE = 64

/** The icons read, by site: a data URL, or null for a site that has none. */
type Kept = Record<string, string>

let keptDir: string | null = null
let kept: Kept | null = null
const reading = new Map<string, Promise<string | null>>()
const missing = new Set<string>()

function load(appDataDir: string): Kept {
  if (kept !== null && keptDir === appDataDir) return kept
  keptDir = appDataDir
  try {
    const path = join(appDataDir, FILE)
    kept = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Kept) : {}
  } catch {
    // why: a kept file that can't be read starts empty; the icons are fetched again.
    kept = {}
  }
  return kept
}

function save(appDataDir: string, all: Kept): void {
  const path = join(appDataDir, FILE)
  try {
    writeFileSync(`${path}.tmp`, JSON.stringify(all))
    renameSync(`${path}.tmp`, path)
  } catch {
    // why: read again next launch.
  }
}

async function fetchBytes(url: string, limit: number, accept: string): Promise<{ bytes: Buffer; type: string; url: string } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await net.fetch(url, { signal: controller.signal, headers: { Accept: accept }, redirect: 'follow' })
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
    return { bytes: Buffer.concat(chunks), type: (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase(), url: res.url || url }
  } catch {
    // why: a site that can't be reached (offline, timed out, refused) has no icon.
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** The icon links a page names, the one nearest `SIDE` first. */
export function iconLinks(html: string, base: string): string[] {
  const found: Array<{ href: string; size: number }> = []
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? ''
    if (!/(^|\s)(icon|apple-touch-icon)(\s|$)/.test(rel)) continue
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]
    if (href === undefined) continue
    let url: string
    try {
      url = new URL(href.replace(/&amp;/g, '&'), base).toString()
    } catch {
      // why: an href that won't parse is no icon.
      continue
    }
    const sizes = /\bsizes\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? ''
    const side = /svg/i.test(tag) || sizes === 'any' ? SIDE : Math.max(0, ...[...sizes.matchAll(/(\d+)x\d+/gi)].map((m) => Number(m[1])))
    // Unsized: an apple-touch-icon is 180 px, an icon most often 16 or 32.
    found.push({ href: url, size: side > 0 ? side : rel.includes('apple') ? 180 : 32 })
  }
  // At least `SIDE` and the smallest such, then the largest smaller.
  const score = (s: number) => (s >= SIDE ? s - SIDE : 10_000 - s)
  return found.sort((a, b) => score(a.size) - score(b.size)).map((f) => f.href)
}

/** An image's bytes as a small data URL, or null when it isn't one. */
function asDataUrl(bytes: Buffer, type: string): string | null {
  if (type === 'image/png' || type === 'image/jpeg') {
    const image = nativeImage.createFromBuffer(bytes)
    if (image.isEmpty()) return null
    const { width, height } = image.getSize()
    const small = width > SIDE || height > SIDE ? image.resize(width >= height ? { width: SIDE } : { height: SIDE }) : image
    return `data:image/png;base64,${small.toPNG().toString('base64')}`
  }
  if (!/^image\//.test(type) || bytes.length > KEPT_RAW_LIMIT) return null
  return `data:${type};base64,${bytes.toString('base64')}`
}

async function read(site: string): Promise<string | null> {
  // `ALEPH_SITE_ICON_URL` stands in for the sites under test, as
  // `ALEPH_ARCHIVE_URL` does for the archive: their front pages at `/site/<site>/`.
  const stand = process.env['ALEPH_SITE_ICON_URL']
  const front = stand === undefined ? `https://${site}/` : `${stand}/site/${site}/`
  const page = await fetchBytes(front, PAGE_LIMIT, 'text/html,application/xhtml+xml')
  const candidates = page !== null && /html/.test(page.type) ? iconLinks(page.bytes.toString('utf8'), page.url) : []
  candidates.push(new URL('/favicon.ico', page?.url ?? front).toString())
  for (const url of candidates.slice(0, 4)) {
    const got = await fetchBytes(url, ICON_LIMIT, 'image/*')
    if (got === null) continue
    // A server that names no type: a .ico is an icon, a .svg a drawing.
    const type = got.type !== '' && got.type !== 'application/octet-stream' ? got.type : /\.ico(\?|$)/i.test(url) ? 'image/x-icon' : /\.svg(\?|$)/i.test(url) ? 'image/svg+xml' : ''
    const data = asDataUrl(got.bytes, type)
    if (data !== null) return data
  }
  return null
}

/**
 * The icon of `site`, as a data URL, or null: none for a site whose icon
 * doesn't show (`siteIconShows`), or one that has none. Read once, then kept.
 */
export function siteIcon(appDataDir: string, previews: PreviewSettings | null, site: string): Promise<string | null> {
  if (!siteIconShows(previews, site)) return Promise.resolve(null)
  const all = load(appDataDir)
  const known = all[site]
  if (known !== undefined) return Promise.resolve(known)
  if (missing.has(site)) return Promise.resolve(null)
  let pending = reading.get(site)
  if (pending === undefined) {
    pending = read(site).then((icon) => {
      reading.delete(site)
      if (icon === null) missing.add(site)
      else {
        all[site] = icon
        save(appDataDir, all)
      }
      return icon
    })
    reading.set(site, pending)
  }
  return pending
}

/** The icons kept, of the sites whose icon shows: the phone's snapshot carries them. */
export function keptSiteIcons(appDataDir: string, previews: PreviewSettings | null): Record<string, string> {
  const all = load(appDataDir)
  const out: Record<string, string> = {}
  for (const [site, icon] of Object.entries(all)) if (siteIconShows(previews, site)) out[site] = icon
  return out
}

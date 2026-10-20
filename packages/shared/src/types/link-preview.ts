// Web embeds (MD3, docs/plans/media-figures.md): a row whose whole text is
// one web link shows, under it, a player (YouTube, Vimeo) or a preview card
// (the page's title, description and image). Nothing is fetched from a site
// before the person says yes to it, asked once per site; the answers are
// the workspace's, kept in its settings and listed in Settings › Previews.

/** What shows under a link's row. */
export interface LinkPreview {
  url: string
  /** The site it was asked about, `youtube.com`. */
  site: string
  /** A player's embed address, for a video site; null for a card. */
  player: string | null
  title: string | null
  description: string | null
  /** The page's image, fetched by the app, as a data URL. */
  image: string | null
  /** The site's own name, `og:site_name`. */
  siteName: string | null
}

/** Each site's answer: true shows previews from it, false never asks again. */
export type PreviewSites = Record<string, boolean>

/** Settings › Previews: each site's answer, and whether a link's page is read before its site is asked. */
export interface PreviewSettings {
  sites: PreviewSites
  /**
   * Read pages before asking: the question comes only with something to
   * show (2026-10-16). On unless turned off.
   */
  readAhead: boolean
}

export const DEFAULT_PREVIEW_SETTINGS: PreviewSettings = { sites: {}, readAhead: true }

/** The previews' answers as stored, entries that aren't yes or no dropped. */
export function readPreviewSites(raw: unknown): PreviewSites {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: PreviewSites = {}
  for (const [site, yes] of Object.entries(raw as Record<string, unknown>)) if (typeof yes === 'boolean') out[site] = yes
  return out
}

/** The previews' settings as stored, read safely: what isn't understood falls back to the defaults. */
export function readPreviewSettings(raw: unknown): PreviewSettings {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { sites: {}, readAhead: DEFAULT_PREVIEW_SETTINGS.readAhead }
  const r = raw as Record<string, unknown>
  return {
    sites: readPreviewSites(r['sites']),
    readAhead: typeof r['readAhead'] === 'boolean' ? r['readAhead'] : DEFAULT_PREVIEW_SETTINGS.readAhead,
  }
}

/** The site a URL is asked about: its host, without `www.`. Null for a URL that isn't http(s). */
export function previewSiteOf(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    return u.hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return null
  }
}

/** A video site's player for `url`, privacy-enhanced where the site offers it; null for any other page. */
export function playerUrlOf(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^www\.|^m\./, '').toLowerCase()
  const id = /^[\w-]{6,}$/
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    const v = u.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([\w-]+)/.exec(u.pathname)?.[1] ?? null
    return v !== null && id.test(v) ? `https://www.youtube-nocookie.com/embed/${v}` : null
  }
  if (host === 'youtu.be') {
    const v = u.pathname.slice(1).split('/')[0] ?? ''
    return id.test(v) ? `https://www.youtube-nocookie.com/embed/${v}` : null
  }
  if (host === 'vimeo.com') {
    const v = /^\/(\d+)/.exec(u.pathname)?.[1]
    return v !== undefined ? `https://player.vimeo.com/video/${v}` : null
  }
  return null
}

// Web embeds (MD3, docs/plans/media-figures.md): a web link shows, under its
// row, a player (YouTube, Vimeo) or a preview card (the page's title,
// description and image), once you show it from its toolbar, or by itself as
// the link lands while Settings › Previews adds them automatically
// (docs/plans/web-link-pill.md, your words of 2026-11-17: no question under a
// link, and the setting adds previews, it never hides one that is there).
// Which cards are open is kept per view, as an image's figure is; the
// settings are the workspace's.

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

/** Each site a preview has shown from: true while its switch is on, false once switched off. */
export type PreviewSites = Record<string, boolean>

/** Settings › Previews: whether a link gets its preview automatically, and each site's switch. */
export interface PreviewSettings {
  /** A link gets its preview as it lands, from every site not switched off. Off until turned on. */
  on: boolean
  sites: PreviewSites
}

export const DEFAULT_PREVIEW_SETTINGS: PreviewSettings = { on: false, sites: {} }

/**
 * Whether a link to `site` gets its preview automatically, as it lands:
 * Settings › Previews on, and the site not switched off. A site never seen
 * gets one, and joins the list with its first preview. A preview that is
 * there stays whatever this says, and a link's toolbar shows or removes one.
 */
export function previewsAuto(previews: PreviewSettings | null | undefined, site: string | null): boolean {
  return previews?.on === true && site !== null && previews.sites[site] !== false
}

/**
 * Whether `site`'s icon is read and drawn before its links: a site a preview
 * has shown from and not switched off, whatever the main switch says, since
 * what is there stays; and, while previews are added automatically, every
 * site not switched off.
 */
export function siteIconShows(previews: PreviewSettings | null | undefined, site: string | null): boolean {
  return site !== null && (previews?.sites[site] === true || previewsAuto(previews, site))
}

/** The previews' answers as stored, entries that aren't yes or no dropped. */
export function readPreviewSites(raw: unknown): PreviewSites {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: PreviewSites = {}
  for (const [site, yes] of Object.entries(raw as Record<string, unknown>)) if (typeof yes === 'boolean') out[site] = yes
  return out
}

/**
 * The previews' settings as stored, read safely: what isn't understood falls
 * back to the defaults. Settings from before the switch (2026-11-17) have
 * none: previews stay on where a site was said yes to, so nothing you chose
 * goes dark, and start off elsewhere. Their `readAhead` is dropped.
 */
export function readPreviewSettings(raw: unknown): PreviewSettings {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_PREVIEW_SETTINGS, sites: {} }
  const r = raw as Record<string, unknown>
  const sites = readPreviewSites(r['sites'])
  return { on: typeof r['on'] === 'boolean' ? r['on'] : Object.values(sites).includes(true), sites }
}

/** The site a URL is asked about: its host, without `www.`. Null for a URL that isn't http(s). */
export function previewSiteOf(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    return u.hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    // why: text that isn't a URL has no site.
    return null
  }
}

/** A video site's player for `url`, privacy-enhanced where the site offers it; null for any other page. */
export function playerUrlOf(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    // why: text that isn't a URL has no player.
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

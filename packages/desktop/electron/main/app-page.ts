// A window holds Aleph's page and nothing else (S1, docs/engine.md, The
// window's own page). The preload runs in whatever page a
// window shows, so a web page that reached one would hold the whole bridge.
// Three guards keep it out: every navigation and redirect of a window away
// from Aleph's page is refused, a web address going to the browser; every
// window's new-window request is refused the same way; and every channel
// answers only a call from Aleph's page (`ipc/guard.ts`).

/** The page every Aleph window loads: the dev server's address, or the built `index.html` as a file address. */
let appPage: string | null = null

/** Set once, at start, from where the windows load their page. */
export function setAppPage(url: string): void {
  appPage = url
}

/**
 * Whether `url` is Aleph's own page, at any hash (quick capture's is
 * `#capture`): the dev server's origin, or the same file.
 */
export function isAppPage(url: string, page: string | null = appPage): boolean {
  if (page === null) return false
  let at: URL
  let own: URL
  try {
    at = new URL(url)
    own = new URL(page)
  } catch {
    // why: an address that won't parse is no page of ours.
    return false
  }
  if (own.protocol === 'file:') return at.protocol === 'file:' && at.host === own.host && at.pathname === own.pathname
  return at.origin === own.origin && (own.protocol === 'http:' || own.protocol === 'https:')
}

/** A web address, which the browser opens. */
export function isWebAddress(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://')
}

/** What a guarded window does with a navigation's address. */
export type NavigationVerdict = 'stay' | 'browser' | 'refuse'

/** A navigation to `url`: Aleph's page goes on, a web address goes to the browser, anything else nowhere. */
export function navigationVerdict(url: string, page: string | null = appPage): NavigationVerdict {
  if (isAppPage(url, page)) return 'stay'
  return isWebAddress(url) ? 'browser' : 'refuse'
}

/** The frame an IPC call came from, as Electron gives it: `null` once it has gone. */
export interface SenderFrame {
  readonly url: string
  readonly parent: unknown
}

/** Whether a call came from Aleph's page, in a window's top frame. */
export function fromAppPage(frame: SenderFrame | null | undefined, page: string | null = appPage): boolean {
  return frame !== null && frame !== undefined && frame.parent === null && isAppPage(frame.url, page)
}

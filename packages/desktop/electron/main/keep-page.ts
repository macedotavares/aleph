// Keep page's reading of the web (docs/plans/keep-page.md): a page loaded in
// a hidden window with its own scripts running, as a browser shows it (your
// answer of 2026-11-17), read by Readability into an article's blocks; and
// what it drew folded into one self-contained HTML file (its stylesheets and
// images inside it, its scripts left out); and its address sent to a web
// archive. Nothing here writes the workspace: the services make the kept page
// (`services/keep-page.ts`).
//
// One window, with every check on: its session forgets all at once, and it
// asks for nothing (no permission, no pop-up, no sound). The fold copies what
// the page drew, takes out everything that could run (`DRAWN`), and the main
// process reads the stylesheets and images it names, each a public http(s)
// address (`pageNamedAddress`), so the page can't choose a file on the Mac
// (docs/quality/security-findings.md, S2, fixed 2026-12-08).

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { BrowserWindow, net, session } from 'electron'
import type { ArticleBlock, KeepEstimate } from '@aleph/shared'
import { pageNamedAddress, readWebBody, type WebBody } from './web-read.js'

/** The session the live window uses: in memory, gone with the app. */
const LIVE_PARTITION = 'keep-page-live'
/** A page that hasn't loaded by then is read as it stands. */
const LOAD_MS = 20_000
/** A page whose scripts still change it after this long is read as it stands. */
const SETTLE_MS = 6000
/** How long a page holds still to count as drawn. */
const QUIET_MS = 700

let liveReady = false
function liveSession(): Electron.Session {
  const s = session.fromPartition(LIVE_PARTITION)
  if (!liveReady) {
    liveReady = true
    s.setPermissionRequestHandler((_wc, _permission, callback) => { callback(false) })
    s.setPermissionCheckHandler(() => false)
    s.on('will-download', (event) => { event.preventDefault() })
  }
  return s
}

let readability: string | null = null
const readabilitySource = () => (readability ??= readFileSync(createRequire(import.meta.url).resolve('@mozilla/readability/Readability.js'), 'utf8'))

/** Reads the article into blocks: headings by level, the rest paragraphs. */
const EXTRACT = `(() => {
  const article = new Readability(document.cloneNode(true)).parse()
  if (!article) return { title: document.title || location.href, blocks: [] }
  const box = document.createElement('div')
  box.innerHTML = article.content
  const blocks = []
  const text = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim()
  const walk = (el) => {
    for (const child of el.children) {
      const tag = child.tagName.toLowerCase()
      const h = /^h([1-6])$/.exec(tag)
      if (h) { const t = text(child); if (t) blocks.push({ level: Number(h[1]), text: t }); continue }
      if (['p', 'li', 'blockquote', 'pre', 'figcaption', 'dd', 'dt'].includes(tag)) { const t = text(child); if (t) blocks.push({ level: 0, text: t }); continue }
      walk(child)
    }
  }
  walk(box)
  return { title: article.title || document.title || location.href, blocks }
})()`

/** Resolves once the page holds still for `QUIET_MS`, or after `SETTLE_MS` whatever it does. */
const SETTLE = `new Promise((resolve) => {
  let quiet
  const done = () => { observer.disconnect(); clearTimeout(quiet); resolve(true) }
  const observer = new MutationObserver(() => { clearTimeout(quiet); quiet = setTimeout(done, ${QUIET_MS}) })
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  quiet = setTimeout(done, ${QUIET_MS})
  setTimeout(done, ${SETTLE_MS})
})`

/**
 * The banners and pop-ups a page's scripts draw over it, cleared before it
 * is read (your answer of 2026-11-17): the known consent tools by their
 * names, then whatever is pinned over more than a fifth of the window, and
 * any dialog, and the scroll a pop-up locks, unlocked. A pinned header, a
 * strip, stays.
 */
const CLEAR = `(() => {
  const consent = [
    '#onetrust-consent-sdk', '#onetrust-banner-sdk', '#CybotCookiebotDialog', '#CybotCookiebotDialogBodyUnderlay',
    '#didomi-host', '#didomi-notice', '.qc-cmp2-container', '#qc-cmp2-container', '#truste-consent-track',
    '.truste_box_overlay', '#usercentrics-root', '#cmpbox', '#cmpwrapper', '.cc-window', '#cookie-banner',
    '.cookie-banner', '#cookie-notice', '#cookieConsent', '.osano-cm-window', '[id^="sp_message_container"]',
    '.fc-consent-root', '#gdpr-consent-tool-wrapper', '#iubenda-cs-banner', '.klaro', '#axeptio_overlay',
  ]
  for (const selector of consent) for (const el of [...document.querySelectorAll(selector)]) el.remove()
  const area = innerWidth * innerHeight
  for (const el of [...document.querySelectorAll('body *')]) {
    if (!el.isConnected) continue
    const style = getComputedStyle(el)
    const dialog = el.tagName === 'DIALOG' || el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true'
    if (style.position !== 'fixed' && !dialog) continue
    const r = el.getBoundingClientRect()
    const seen = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0))
    if (dialog || seen / area > 0.2) el.remove()
  }
  for (const el of [document.documentElement, document.body]) if (el) el.style.setProperty('overflow', 'visible', 'important')
  return true
})()`

/** The policy the copy carries first in its head: nothing in it runs, from any address. */
export const COPY_POLICY = "script-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'"

/**
 * What the page drew, ready to fold: its HTML, with each stylesheet and
 * picture it names standing as a numbered mark (`mark`, a fresh one each
 * fold, so no page can write one), and their addresses in order.
 */
export interface Drawn {
  html: string
  styles: string[]
  images: string[]
}

/**
 * What the page drew, as a copy that can run nothing: a deep copy of the
 * document, never attached, so nothing in it loads or runs. Out go its
 * scripts, frames, plugins, `<base>`, meta refresh and policies, every `on…`
 * handler and `srcdoc`; each picture keeps the address the live page chose
 * from its `srcset`, and each stylesheet becomes an empty `<style>`, both
 * marked for `foldDrawn`. First in its head, `COPY_POLICY`, then one `<base>`
 * holding the page's own address.
 */
export const drawnScript = (mark: string): string => `(() => {
  const doc = document.documentElement.cloneNode(true)
  // Each picture's address as the live page chose it, paired by order before anything goes.
  const live = [...document.querySelectorAll('img')]
  const chosen = new Map([...doc.querySelectorAll('img')].map((img, i) => [img, (live[i] && live[i].currentSrc) || img.src]))
  const gone = 'script, noscript, base, iframe, frame, frameset, object, embed, applet, portal, picture > source, meta[http-equiv="refresh" i], meta[http-equiv="content-security-policy" i]'
  for (const el of [...doc.querySelectorAll(gone)]) el.remove()
  const images = []
  for (const img of [...doc.querySelectorAll('img')]) {
    const src = chosen.get(img)
    for (const a of ['src', 'srcset', 'sizes', 'loading']) img.removeAttribute(a)
    if (src) { img.setAttribute('${mark}-img', String(images.length)); images.push(src) }
  }
  for (const el of [doc, ...doc.querySelectorAll('*')]) for (const a of [...el.attributes]) if (/^on/i.test(a.name) || /^srcdoc$/i.test(a.name)) el.removeAttribute(a.name)
  const styles = []
  for (const link of [...doc.querySelectorAll('link[rel~="stylesheet" i]')]) {
    if (!link.href) { link.remove(); continue }
    const style = document.createElement('style')
    style.setAttribute('${mark}-css', String(styles.length))
    if (link.media) style.setAttribute('media', link.media)
    styles.push(link.href)
    link.replaceWith(style)
  }
  let head = doc.querySelector('head')
  if (!head) { head = document.createElement('head'); doc.prepend(head) }
  const policy = document.createElement('meta')
  policy.setAttribute('http-equiv', 'Content-Security-Policy')
  policy.setAttribute('content', ${JSON.stringify(COPY_POLICY)})
  const base = document.createElement('base')
  base.href = document.baseURI
  head.prepend(policy, base)
  return { html: '<!doctype html>\\n' + doc.outerHTML, styles, images }
})()`

/** The most a stylesheet or a picture of the copy may weigh, and how long it may take. */
const FOLD_LIMIT = 25_000_000
const FOLD_TIMEOUT_MS = LOAD_MS
/** How many of them are read at once: a browser's six to a host. */
const FOLD_AT_ONCE = 6

/** A stylesheet or a picture read from the web, or null: `readWebBody`, or a test's stand-in. */
export type ReadNamed = (url: string, accept: string) => Promise<WebBody | null>

const readNamed: ReadNamed = async (url, accept) => {
  const got = await readWebBody(url, FOLD_LIMIT, accept, FOLD_TIMEOUT_MS)
  return got === 'signIn' ? null : got
}

/** `job` on each item, `FOLD_AT_ONCE` at a time, the answers in the items' order. */
async function inTurns<T, R>(items: readonly T[], job: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await job(items[i] as T)
    }
  }
  await Promise.all(Array.from({ length: Math.min(FOLD_AT_ONCE, items.length) }, worker))
  return out
}

/** A value fit for a double-quoted attribute. */
const attr = (value: string) => value.replace(/&/gu, '&amp;').replace(/"/gu, '&quot;')

/**
 * The drawn page folded into one file: each stylesheet and picture it names
 * read through `read` when `pageNamedAddress` allows it against `page` (the
 * address you kept), so only a public http(s) address, or one on the page's
 * own host, is ever read; any other is left out. A stylesheet that can't be
 * read is left out; a picture keeps its web address. A picture already a
 * `data:` address stays as it is.
 */
export async function foldDrawn(drawn: Drawn, mark: string, page: string, read: ReadNamed = readNamed): Promise<string> {
  const styles = await inTurns(drawn.styles, async (named) => {
    const at = pageNamedAddress(named, page)
    const got = at === null ? null : await read(at, 'text/css,*/*;q=0.1')
    // A stylesheet's text can't close its own `<style>`.
    return got === null ? null : got.bytes.toString('utf8').replace(/<\/(style)/giu, '<\\/$1')
  })
  const images = await inTurns(drawn.images, async (named) => {
    if (/^data:image\//iu.test(named)) return named
    const at = pageNamedAddress(named, page)
    if (at === null) return null
    const got = await read(at, 'image/*')
    if (got === null) return at
    const type = /^[\w.+-]+\/[\w.+-]+$/u.exec((got.type.split(';')[0] ?? '').trim())?.[0] ?? 'application/octet-stream'
    return `data:${type};base64,${got.bytes.toString('base64')}`
  })
  return drawn.html
    .replace(new RegExp(`<style ${mark}-css="(\\d+)"((?: media="[^"]*")?)></style>`, 'gu'), (_m, i: string, media: string) => {
      const css = styles[Number(i)]
      return css === null || css === undefined ? '' : `<style${media}>${css}</style>`
    })
    .replace(new RegExp(` ${mark}-img="(\\d+)"`, 'gu'), (_m, i: string) => {
      const src = images[Number(i)]
      return src === null || src === undefined ? '' : ` src="${attr(src)}"`
    })
}

/** Loads `url` in `win`, read as it stands after `LOAD_MS`. */
async function load(win: BrowserWindow, url: string): Promise<void> {
  const loaded = win.loadURL(url).catch(() => {
    // why: a page that fails to load is read as it stands, as one still loading at `LOAD_MS` is.
  })
  await Promise.race([loaded, new Promise((resolve) => setTimeout(resolve, LOAD_MS))])
}

/** A page loaded in a hidden window with its scripts running, drawn, `job` run on it, the window closed after. */
async function withLivePage<T>(url: string, job: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const win = new BrowserWindow({
    show: false,
    // A desktop's width, so a page lays out as it does in a browser window.
    width: 1280,
    height: 900,
    webPreferences: { session: liveSession(), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, images: true },
  })
  win.webContents.setAudioMuted(true)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await load(win, url)
    await run(win, SETTLE)
    await run(win, CLEAR)
    return await job(win)
  } finally {
    win.destroy()
  }
}

/** Runs code in the page's isolated world, which the page's own scripts never see. */
const run = <T>(win: BrowserWindow, code: string): Promise<T> => win.webContents.executeJavaScriptInIsolatedWorld(1, [{ code }]) as Promise<T>

/** The article's title and blocks, from the page as it drew. */
export function readArticle(url: string): Promise<{ title: string; blocks: ArticleBlock[] }> {
  return withLivePage(url, (win) => run(win, `${readabilitySource()}\n${EXTRACT}`))
}

/** The page as one self-contained HTML file, as it drew, running nothing (`drawnScript`, `foldDrawn`). */
export async function foldCopy(url: string): Promise<string> {
  const mark = `data-aleph-fold-${randomUUID().replace(/-/gu, '')}`
  const drawn = await withLivePage(url, (win) => run<Drawn>(win, drawnScript(mark)))
  return foldDrawn(drawn, mark, url)
}

/** The tallest picture a page is taken in, in pixels: WebP holds 16,383 at most. */
const PICTURE_MAX_PIXELS = 16_383

/**
 * A picture of the whole page as it drew, banners cleared, as WebP (your
 * answer of 2026-11-17): Chromium's full-page capture through the window's
 * devtools protocol: at twice the pixels while the page fits, once past
 * that, cut at `PICTURE_MAX_PIXELS` (2026-11-17: a long page at twice came
 * back empty, past what WebP holds). An empty capture is a failure.
 */
export function capturePicture(url: string): Promise<Buffer> {
  return withLivePage(url, async (win) => {
    const dbg = win.webContents.debugger
    dbg.attach('1.3')
    try {
      const metrics = (await dbg.sendCommand('Page.getLayoutMetrics')) as { cssContentSize: { width: number; height: number } }
      const width = Math.ceil(metrics.cssContentSize.width)
      const full = Math.ceil(metrics.cssContentSize.height)
      const scale = full * 2 <= PICTURE_MAX_PIXELS ? 2 : 1
      await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: scale, mobile: false })
      const height = Math.min(full, Math.floor(PICTURE_MAX_PIXELS / scale))
      const shot = (await dbg.sendCommand('Page.captureScreenshot', {
        format: 'webp',
        quality: 82,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height, scale: 1 },
      })) as { data?: string }
      const webp = Buffer.from(shot.data ?? '', 'base64')
      if (webp.length === 0) throw new Error('the page came back with no picture')
      return webp
    } finally {
      dbg.detach()
    }
  })
}

/** The size before you commit: the article's words, and the copy's bytes, its images' asked of the web. */
export function estimateKeep(url: string): Promise<KeepEstimate> {
  return withLivePage(url, async (win) => {
    const read = await run<{ title: string; blocks: ArticleBlock[] }>(win, `${readabilitySource()}\n${EXTRACT}`)
    const page = await run<{ html: number; images: string[] }>(win, `({ html: document.documentElement.outerHTML.length, images: [...document.images].map((i) => i.currentSrc || i.src).filter(Boolean).slice(0, 50) })`)
    let bytes = page.html
    await Promise.all(
      page.images.map(async (src) => {
        // Only an address the fold would read (`foldDrawn`).
        const at = pageNamedAddress(src, url)
        if (at === null) return
        try {
          const res = await net.fetch(at, { method: 'HEAD' })
          bytes += Number(res.headers.get('content-length') ?? 0) * 1.37 // a data URL's base64
        } catch {
          // why: an image the web won't size counts nothing.
        }
      }),
    )
    const words = read.blocks.reduce((n, b) => n + b.text.split(/\s+/).filter(Boolean).length, 0)
    return { title: read.title, words, bytes: Math.round(bytes) }
  })
}

/**
 * The web archives Keep page sends an address to (docs/plans/keep-page.md):
 * each takes an address and gives back where it saved it, so another
 * replaces or joins the Wayback Machine without touching the rest.
 */
export interface WebArchive {
  id: string
  name: string
  save: (url: string) => Promise<string>
}

export const ARCHIVES: WebArchive[] = [
  {
    id: 'wayback',
    name: 'the Wayback Machine',
    // Save Page Now's anonymous request; the saved address is where it lands.
    // `ALEPH_ARCHIVE_URL` stands in for it under test, as `ALEPH_PLACES_URL` does for the places' lookup.
    save: async (url) => {
      const base = process.env['ALEPH_ARCHIVE_URL'] ?? 'https://web.archive.org'
      const res = await net.fetch(`${base}/save/${url}`, { method: 'GET', redirect: 'follow' })
      if (!res.ok) throw new Error(`the Wayback Machine answered ${res.status}`)
      // Where the save landed; Electron's fetch says nothing of a redirect, so
      // without the header, the page's latest capture, this one just after a
      // save (2026-11-17: the field stayed empty).
      const at = res.headers.get('content-location')
      return at !== null ? new URL(at, base).href : `${base}/web/${url}`
    },
  },
]

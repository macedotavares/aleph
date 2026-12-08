// Keep page's reading of the web (docs/plans/keep-page.md): a page loaded in
// a hidden window with its own scripts running, as a browser shows it (your
// answer of 2026-11-17), read by Readability into an article's blocks; and
// what it drew folded into one self-contained HTML file (its stylesheets and
// images inside it, its scripts left out) in a second window that runs none;
// and its address sent to a web archive. Nothing here writes the workspace:
// the services make the kept page (`services/keep-page.ts`).
//
// Two windows, because folding fetches every stylesheet and image across
// sites with the browser's checks off: the page's own scripts never run
// there. The live window keeps every check, its session forgets all at
// once, and it asks for nothing (no permission, no pop-up, no sound).

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserWindow, net, session } from 'electron'
import type { ArticleBlock, KeepEstimate } from '@aleph/shared'

/** The session the folding window uses: the page's own scripts refused. */
const PARTITION = 'keep-page'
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

let sessionReady = false
function readingSession(): Electron.Session {
  const s = session.fromPartition(PARTITION)
  if (!sessionReady) {
    sessionReady = true
    // Its own scripts never run: requests for them are refused, and the
    // page is told it may run none, inline ones included.
    s.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => { callback({ cancel: details.resourceType === 'script' }) })
    s.webRequest.onHeadersReceived((details, callback) => {
      const headers = { ...details.responseHeaders }
      if (details.resourceType === 'mainFrame') headers['Content-Security-Policy'] = ["script-src 'none'"]
      callback({ responseHeaders: headers })
    })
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

/** Folds the page into one file: stylesheets and images inside it, no scripts. */
const FOLD = `(async () => {
  const toData = async (url) => {
    try {
      const res = await fetch(url)
      const blob = await res.blob()
      return await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(url); r.readAsDataURL(blob) })
    } catch { return url }
  }
  for (const s of [...document.querySelectorAll('script, noscript, iframe')]) s.remove()
  for (const link of [...document.querySelectorAll('link[rel~="stylesheet"]')]) {
    try {
      const css = await (await fetch(link.href)).text()
      const style = document.createElement('style')
      style.textContent = css
      link.replaceWith(style)
    } catch { link.remove() }
  }
  for (const img of [...document.querySelectorAll('img')]) {
    if (img.currentSrc || img.src) img.src = await toData(img.currentSrc || img.src)
    img.removeAttribute('srcset')
    img.removeAttribute('loading')
  }
  for (const el of [...document.querySelectorAll('*')]) for (const a of [...el.attributes]) if (/^on/i.test(a.name)) el.removeAttribute(a.name)
  // The page's own address: the document's base, which in the folding window is the page's.
  const base = document.createElement('base')
  base.href = document.baseURI
  document.head.prepend(base)
  return '<!doctype html>\\n' + document.documentElement.outerHTML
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

/**
 * What the page drew, its scripts left out, and one `<base>` holding the
 * page's own address: the document as the folding window loads it.
 */
const DRAWN = `(() => {
  const doc = document.documentElement.cloneNode(true)
  for (const s of [...doc.querySelectorAll('script, noscript, base')]) s.remove()
  const base = document.createElement('base')
  base.href = document.baseURI
  ;(doc.querySelector('head') ?? doc).prepend(base)
  return '<!doctype html>\\n' + doc.outerHTML
})()`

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

/**
 * The page as it drew, loaded from a file with its scripts refused and the
 * browser's checks off, `job` run on it: its stylesheets and images, from
 * any site, fold in. Its `<base>` (`DRAWN`) keeps the page's own addresses.
 */
async function withDrawnPage<T>(html: string, job: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-keep-'))
  const file = join(dir, 'page.html')
  writeFileSync(file, html)
  const win = new BrowserWindow({
    show: false,
    webPreferences: { session: readingSession(), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: false, images: true },
  })
  try {
    await load(win, pathToFileURL(file).href)
    return await job(win)
  } finally {
    win.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Runs code in the page's isolated world, which the page's own scripts never see. */
const run = <T>(win: BrowserWindow, code: string): Promise<T> => win.webContents.executeJavaScriptInIsolatedWorld(1, [{ code }]) as Promise<T>

/** The article's title and blocks, from the page as it drew. */
export function readArticle(url: string): Promise<{ title: string; blocks: ArticleBlock[] }> {
  return withLivePage(url, (win) => run(win, `${readabilitySource()}\n${EXTRACT}`))
}

/** The page as one self-contained HTML file, as it drew. */
export async function foldCopy(url: string): Promise<string> {
  const drawn = await withLivePage(url, (win) => run<string>(win, DRAWN))
  return withDrawnPage(drawn, (win) => run<string>(win, FOLD))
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
      })) as { data: string }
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
        try {
          const res = await net.fetch(src, { method: 'HEAD' })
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

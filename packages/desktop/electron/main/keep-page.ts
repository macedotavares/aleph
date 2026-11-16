// Keep page's reading of the web (docs/plans/keep-page.md): a page loaded in
// a hidden window with its own scripts refused, read by Readability into an
// article's blocks, and folded into one self-contained HTML file (its
// stylesheets and images inside it, its scripts left out); and its address
// sent to a web archive. Nothing here writes the workspace: the services
// make the kept page (`services/keep-page.ts`).

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { BrowserWindow, net, session } from 'electron'
import type { ArticleBlock, KeepEstimate } from '@aleph/shared'

/** The session every reading window shares: the page's own scripts refused. */
const PARTITION = 'keep-page'
/** A page that hasn't loaded by then is read as it stands. */
const LOAD_MS = 20_000

let sessionReady = false
function readingSession(): Electron.Session {
  const s = session.fromPartition(PARTITION)
  if (!sessionReady) {
    sessionReady = true
    // Its own scripts never run: requests for them are refused, and the
    // page is told it may run none, inline ones included.
    s.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => callback({ cancel: details.resourceType === 'script' }))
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
  const base = document.createElement('base')
  base.href = location.href
  document.head.prepend(base)
  return '<!doctype html>\\n' + document.documentElement.outerHTML
})()`

/** A page loaded in a hidden window, `use` run on it, the window closed after. */
async function withPage<T>(url: string, use: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { session: readingSession(), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: false, images: true },
  })
  try {
    await Promise.race([
      win.loadURL(url).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, LOAD_MS)),
    ])
    return await use(win)
  } finally {
    win.destroy()
  }
}

/** Runs code in the page's isolated world: its own scripts, refused, never see it. */
const run = <T>(win: BrowserWindow, code: string): Promise<T> => win.webContents.executeJavaScriptInIsolatedWorld(1, [{ code }]) as Promise<T>

/** The article's title and blocks. */
export function readArticle(url: string): Promise<{ title: string; blocks: ArticleBlock[] }> {
  return withPage(url, (win) => run(win, `${readabilitySource()}\n${EXTRACT}`))
}

/** The page as one self-contained HTML file. */
export function foldCopy(url: string): Promise<string> {
  return withPage(url, (win) => run<string>(win, FOLD))
}

/** The size before you commit: the article's words, and the copy's bytes, its images' asked of the web. */
export function estimateKeep(url: string): Promise<KeepEstimate> {
  return withPage(url, async (win) => {
    const read = await run<{ title: string; blocks: ArticleBlock[] }>(win, `${readabilitySource()}\n${EXTRACT}`)
    const page = await run<{ html: number; images: string[] }>(win, `({ html: document.documentElement.outerHTML.length, images: [...document.images].map((i) => i.currentSrc || i.src).filter(Boolean).slice(0, 50) })`)
    let bytes = page.html
    await Promise.all(
      page.images.map(async (src) => {
        try {
          const res = await net.fetch(src, { method: 'HEAD' })
          bytes += Number(res.headers.get('content-length') ?? 0) * 1.37 // a data URL's base64
        } catch {
          // An image the web won't size counts nothing.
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
    save: async (url) => {
      const res = await net.fetch(`https://web.archive.org/save/${url}`, { method: 'GET', redirect: 'follow' })
      if (!res.ok) throw new Error(`the Wayback Machine answered ${res.status}`)
      const at = res.headers.get('content-location')
      return at !== null ? new URL(at, 'https://web.archive.org').href : res.url
    },
  },
]

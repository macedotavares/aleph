// A window holds Aleph's page and nothing else (S1, docs/engine.md, The
// window's own page): a web link dropped on the sidebar, the
// title bar or the quick-capture window leaves the window on Aleph's page; a
// link the page follows goes to the browser; and a page that reaches the
// window anyway can call nothing Aleph's own page can. The drops go through
// Chromium's own drag path (CDP's Input.dispatchDragEvent), which is where a
// drop's default load lives. A local server stands in for the web.

import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
${drawer('fp100000-0000-4000-a000-000000000001')}`

let server: Server
let requests: string[] = []
let origin = ''

test.beforeAll(async () => {
  server = createServer((req, res) => {
    requests.push(req.url ?? '')
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<!doctype html><title>Elsewhere</title><p>A page on the web.</p>')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => { resolve() }))
})

test.beforeEach(() => {
  requests = []
})

/** The browser's opens, recorded in the main process and kept from the Mac's browser. */
async function holdBrowser(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const g = globalThis as { __opened?: string[] }
    g.__opened = []
    shell.openExternal = async (url: string) => {
      inPage(g.__opened).push(url)
    }
  })
}
const opened = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as { __opened?: string[] }).__opened ?? [])

/** Every window's address, from the main process. */
const addresses = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.webContents.getURL()))

/**
 * A web link dragged in from a browser and let go at viewport (x, y),
 * through Chromium's drag path: enter, over, drop.
 */
async function dropLink(page: Page, x: number, y: number, url: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  const data = {
    items: [
      { mimeType: 'text/uri-list', data: url },
      { mimeType: 'text/plain', data: url },
    ],
    dragOperationsMask: 1 | 2 | 16,
  }
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await cdp.send('Input.dispatchDragEvent', { type, x, y, data })
  }
  await cdp.detach()
}

async function centreOf(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const box = await page.locator(selector).first().boundingBox()
  if (box === null) throw new Error(`${selector} has no box`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The window is still on Aleph's page: its sidebar there, its address its own. */
async function stillAleph(page: Page, own: string): Promise<void> {
  // Long enough for a load the drop started to land.
  await page.waitForTimeout(1500)
  expect(page.url()).toBe(own)
  expect(requests).toEqual([])
}

test('a web link dropped on the sidebar or the title bar leaves the window on Aleph', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await holdBrowser(app)
    const own = page.url()

    const label = await centreOf(page, '.sidebar-item-label')
    await dropLink(page, label.x, label.y, `${origin}/sidebar`)
    await stillAleph(page, own)
    await expect(page.locator('.sidebar-item-label').first()).toBeVisible()

    // The strip across the window's top, beside the sidebar's toggle.
    const width = await page.evaluate(() => window.innerWidth)
    await dropLink(page, width / 2, 8, `${origin}/top`)
    await stillAleph(page, own)

    expect(await addresses(app)).toEqual([own])
    // A drop opens nothing in the browser either.
    expect(await opened(app)).toEqual([])
  } finally {
    await ws.close()
  }
})

test('a drop Chromium would load is refused by the main process too', async () => {
  // Electron's windows load no dropped link by default (`navigateOnDragDrop`
  // off). A window with it on shows the drag above is the one that loads,
  // and that the main process's guard holds should a window ever turn it on.
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await holdBrowser(app)
    const own = page.url()
    const made = app.waitForEvent('window')
    await app.evaluate(({ BrowserWindow }, url) => {
      const w = new BrowserWindow({ show: false, webPreferences: { navigateOnDragDrop: true, sandbox: true, contextIsolation: true } })
      void w.loadURL(url)
    }, own)
    const other = await made
    await other.waitForLoadState()
    const before = other.url()
    await dropLink(other, 40, 40, `${origin}/loaded`)
    await stillAleph(other, before)
    // This window has no page of Aleph's to cancel the drop, so the load
    // reaches the main process, which sends a web address to the browser.
    expect(await opened(app)).toEqual([`${origin}/loaded`])
  } finally {
    await ws.close()
  }
})

test('a web link dropped on the quick-capture window leaves it on its page', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await holdBrowser(app)
    const shown = app.waitForEvent('window')
    await page.keyboard.press('ControlOrMeta+k')
    const palette = page.getByRole('dialog', { name: 'Actions' })
    await expect(palette).toBeVisible()
    await page.keyboard.type('quick capture')
    await expect(palette.locator('.global-search-item--selected')).toContainText('Quick capture')
    await page.keyboard.press('Enter')
    const capture = await shown
    await capture.waitForSelector('.capture-window')
    const own = capture.url()
    expect(own).toMatch(/#capture$/)

    const box = await centreOf(capture, '.capture-window')
    // Its edge, outside the row's editor, then the row itself.
    const edge = await capture.locator('.capture-window').first().boundingBox()
    await dropLink(capture, present(edge).x + 4, present(edge).y + 4, `${origin}/capture-edge`)
    await stillAleph(capture, own)
    await dropLink(capture, box.x, box.y, `${origin}/capture`)
    await stillAleph(capture, own)
    expect(await opened(app)).toEqual([])
    expect(page.url()).not.toContain(origin)
  } finally {
    await ws.close()
  }
})

test('a link the page follows goes to the browser, and the window stays on Aleph', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await holdBrowser(app)
    const own = page.url()
    await page.evaluate((url) => {
      const a = document.createElement('a')
      a.href = url
      document.body.append(a)
      a.click()
      a.remove()
    }, `${origin}/followed`)
    await stillAleph(page, own)
    await expect.poll(() => opened(app)).toEqual([`${origin}/followed`])

    // A file's address goes nowhere.
    await page.evaluate(() => {
      window.location.href = 'file:///etc/hosts'
    })
    await page.waitForTimeout(800)
    expect(page.url()).toBe(own)
    expect(await opened(app)).toEqual([`${origin}/followed`])
  } finally {
    await ws.close()
  }
})

test('a page that reaches the window anyway can call no channel', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    // The app's own page answers.
    expect(await page.evaluate(() => (window as unknown as { aleph: { windowId(): Promise<number> } }).aleph.windowId())).toBeGreaterThan(0)
    // The main process loads a web page into the window: the guards on a
    // navigation don't see this way in, so the channels' own check is the
    // one left.
    await app.evaluate(({ BrowserWindow }, url) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      void inPage(BrowserWindow.getAllWindows()[0]).loadURL(url)
    }, `${origin}/inside`)
    await page.waitForURL(`${origin}/inside`)
    const answer = await page.evaluate(async () => {
      const bridge = (window as unknown as { aleph?: { windowId(): Promise<number>; getOrgPath(): Promise<string> } }).aleph
      if (bridge === undefined) return 'no bridge'
      const tries = [() => bridge.windowId(), () => bridge.getOrgPath()]
      const out: string[] = []
      for (const t of tries) {
        try {
          out.push(`answered ${String(await t())}`)
        } catch (err) {
          out.push(`refused: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
      return out.join(' | ')
    })
    expect(answer).not.toContain('answered')
  } finally {
    await ws.close()
  }
})

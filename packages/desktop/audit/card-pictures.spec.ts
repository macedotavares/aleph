// The probe of a card's picture (docs/plans/page-icons-and-covers.md, part 4;
// backlog #1649): a page of 300 cards, each with a 12-megapixel photo as its
// cover, drawn with plain `loading="lazy" decoding="async"` images. First
// the cards with Picture at None, then at Cover: each process's resident
// memory, the window's JS heap, and a scroll from top to end at a steady
// pace, its longest frame, its long tasks, and how many of the cards on
// screen were still waiting for their picture. Thumbnails are built only if
// this shows they are needed.
//
//   AUDIT_SPEC=card-pictures.spec.ts E2E_APP=<build> pnpm efficiency
//
// `PROBE_PHOTOS` names a folder of JPEG photos to use, taken in turn; by
// default six are drawn in the page, 4000 by 3000, and each card links one
// under its own name, so no two cards share an image's address. `PROBE_PACE`
// is the scroll's speed in pixels a second, 2400 by default.

import { existsSync, linkSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { drawer } from '../test-support/org-headings.js'
import { gotoSection, launchWith, type Workspace } from '../e2e/workspace.js'
import { rowOf } from '../e2e/rows.js'
import { metricsNow } from './harness.js'
import { CARD_THUMBS_DIR } from '../electron/main/services/card-thumbs.js'

const CARDS = 300
const SHELF = 'cf100000-0000-4000-a000-000000000000'
const cardId = (n: number) => `cf100000-0000-4000-a000-${String(n + 1).padStart(12, '0')}`
const photoName = (n: number) => `photo-${String(n + 1).padStart(3, '0')}.jpg`
const pace = Number(process.env['PROBE_PACE'] ?? 2400)
const outDir = resolve(import.meta.dirname, 'results')

const source = (): string => {
  const cards = Array.from({ length: CARDS }, (_, n) => `**** Photo ${n + 1}\n${drawer(cardId(n), `:COVER: [[file:assets/${photoName(n)}]]\n`)}`)
  return `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Shelf
${drawer(SHELF, ':LAYOUT: cards\n:CARD_PICTURE: none\n')}${cards.join('')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}`
}

/** Six photos, 4000 by 3000: a gradient under a fine grain, so each compresses as a photo does, about 3 to 6 MB. */
async function drawPhotos(page: Page, dir: string): Promise<string[]> {
  const names: string[] = []
  for (let k = 0; k < 6; k++) {
    const base64 = await page.evaluate(async (seed) => {
      const w = 4000
      const h = 3000
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const g = canvas.getContext('2d')
      if (g === null) throw new Error('no 2d context')
      const fill = g.createLinearGradient(0, 0, w, h)
      fill.addColorStop(0, `hsl(${seed * 60}, 45%, 35%)`)
      fill.addColorStop(1, `hsl(${seed * 60 + 140}, 55%, 70%)`)
      g.fillStyle = fill
      g.fillRect(0, 0, w, h)
      const image = g.getImageData(0, 0, w, h)
      let x = seed * 2654435761
      for (let i = 0; i < image.data.length; i += 4) {
        x = (x * 1103515245 + 12345) >>> 0
        const grain = ((x >>> 16) & 31) - 16
        image.data[i] = (image.data[i] ?? 0) + grain
        image.data[i + 1] = (image.data[i + 1] ?? 0) + grain
        image.data[i + 2] = (image.data[i + 2] ?? 0) + grain
      }
      g.putImageData(image, 0, 0)
      const blob = await new Promise<Blob | null>((done) => {
        canvas.toBlob(done, 'image/jpeg', 0.9)
      })
      if (blob === null) throw new Error('no blob')
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let text = ''
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return btoa(text)
    }, k)
    const path = join(dir, `drawn-${k}.jpg`)
    writeFileSync(path, Buffer.from(base64, 'base64'))
    names.push(path)
  }
  return names
}

/** The photos each card links to under its own name, in the folder's `assets/`. */
async function placePhotos(ws: Workspace): Promise<{ from: string; count: number }> {
  const assets = join(ws.dir, 'assets')
  mkdirSync(assets, { recursive: true })
  const given = process.env['PROBE_PHOTOS']
  // Drawn into the user-data folder, which the workspace's load reads nothing of.
  const drawn = join(ws.dir, 'userdata', 'probe-photos')
  if (given === undefined) mkdirSync(drawn, { recursive: true })
  const photos =
    given === undefined
      ? await drawPhotos(ws.page, drawn)
      : readdirSync(given)
          .filter((f) => /\.jpe?g$/i.test(f))
          .map((f) => join(given, f))
  if (photos.length === 0) throw new Error(`no JPEG photos in ${given ?? 'the drawn folder'}`)
  for (let n = 0; n < CARDS; n++) linkSync(photos[n % photos.length] ?? '', join(assets, photoName(n)))
  return { from: given ?? 'drawn in the page', count: photos.length }
}

const mb = (n: number) => Math.round(n * 10) / 10

/** Each kind of process's resident memory, MB, its total, and the window's JS heap. */
async function memory(app: ElectronApplication, page: Page): Promise<{ resident: Record<string, number>; total: number; heap: number }> {
  const { resident } = await metricsNow(app)
  const heap = await page.evaluate(() => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0)
  const rounded = Object.fromEntries(Object.entries(resident).map(([k, v]) => [k, mb(v)]))
  return { resident: rounded, total: mb(Object.values(resident).reduce((a, b) => a + b, 0)), heap: mb(heap / 1_048_576) }
}

interface Scrolled {
  ms: number
  frames: number
  longest: number
  over50: number
  over100: number
  longTasks: number[]
  /** The most cards on screen at once still waiting for their picture, and the frames that had any. */
  waitingMost: number
  framesWaiting: number
  end: number
}

/** The main column scrolled from top to end at `pxPerSecond`, set each frame: every frame's gap, the long tasks, the pictures on screen not shown. */
const scrollThrough = (page: Page, pxPerSecond: number): Promise<Scrolled> =>
  page.evaluate(async (speed) => {
    const main = document.querySelector<HTMLElement>('.app-main:not(.app-main--side)')
    if (main === null) throw new Error('no main column')
    main.scrollTop = 0
    await new Promise((r) => setTimeout(r, 300))
    const longTasks: number[] = []
    const observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) longTasks.push(Math.round(e.duration))
    })
    observer.observe({ type: 'longtask', buffered: false })
    const waitingNow = (): number => {
      const view = main.getBoundingClientRect()
      let waiting = 0
      for (const img of main.querySelectorAll<HTMLImageElement>('.card-picture-img')) {
        const r = img.getBoundingClientRect()
        if (r.bottom < view.top || r.top > view.bottom) continue
        if (!img.classList.contains('is-shown')) waiting++
      }
      return waiting
    }
    const gaps: number[] = []
    let waitingMost = 0
    let framesWaiting = 0
    const start = performance.now()
    await new Promise<void>((done) => {
      let last = start
      const step = (now: number) => {
        gaps.push(now - last)
        last = now
        const waiting = waitingNow()
        waitingMost = Math.max(waitingMost, waiting)
        if (waiting > 0) framesWaiting++
        const target = ((now - start) / 1000) * speed
        main.scrollTop = target
        if (main.scrollTop + main.clientHeight >= main.scrollHeight - 1 && target > main.scrollTop) done()
        else requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
    observer.disconnect()
    const ms = performance.now() - start
    const rest = gaps.slice(1)
    return {
      ms: Math.round(ms),
      frames: rest.length,
      longest: Math.round(Math.max(0, ...rest) * 10) / 10,
      over50: rest.filter((g) => g > 50).length,
      over100: rest.filter((g) => g > 100).length,
      longTasks,
      waitingMost,
      framesWaiting,
      end: Math.round(main.scrollTop),
    }
  }, pxPerSecond)

/** How long until every card on screen shows its picture, ms; -1 past 15 s. */
const untilShown = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const start = performance.now()
    const main = document.querySelector<HTMLElement>('.app-main:not(.app-main--side)')
    if (main === null) throw new Error('no main column')
    while (performance.now() - start < 15_000) {
      const view = main.getBoundingClientRect()
      const onScreen = [...main.querySelectorAll<HTMLImageElement>('.card-picture-img')].filter((img) => {
        const r = img.getBoundingClientRect()
        return r.bottom >= view.top && r.top <= view.bottom
      })
      if (onScreen.length > 0 && onScreen.every((img) => img.classList.contains('is-shown'))) return Math.round(performance.now() - start)
      await new Promise((r) => requestAnimationFrame(r))
    }
    return -1
  })

/** Resident memory sampled every half second while `work` runs: its peak total, MB. */
async function peakWhile<T>(app: ElectronApplication, page: Page, work: Promise<T>): Promise<{ result: T; peak: number }> {
  const state = { peak: 0, done: false }
  const sampler = (async () => {
    while (!state.done) {
      state.peak = Math.max(state.peak, (await memory(app, page)).total)
      await new Promise((r) => setTimeout(r, 500))
    }
  })()
  const result = await work
  state.done = true
  await sampler
  return { result, peak: state.peak }
}

test('300 cards, each a 12-megapixel photo: memory and the longest frame, at None and at Cover', async () => {
  test.setTimeout(10 * 60_000)
  const ws = await launchWith(source(), { checkChanges: false })
  const log: string[] = []
  const note = (line: string) => {
    log.push(line)
    console.log(line)
  }
  try {
    const { page, app } = ws
    const photos = await placePhotos(ws)
    note(`photos: ${photos.count}, ${photos.from}; ${CARDS} cards; pace ${pace} px/s; window ${JSON.stringify(page.viewportSize())}`)
    await gotoSection(page, 'Notebook')
    await page.waitForTimeout(1500)
    const home = await memory(app, page)
    note(`at Home: ${JSON.stringify(home)}`)

    await rowOf(page, SHELF).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.app-main:not(.app-main--side) .card-grid .outline-item.card-row').first()).toBeVisible()
    await page.waitForTimeout(1500)
    const none = await memory(app, page)
    note(`Shelf at None: ${JSON.stringify(none)}`)
    const noneScroll = await peakWhile(app, page, scrollThrough(page, pace))
    note(`scroll at None: ${JSON.stringify(noneScroll.result)}, peak ${noneScroll.peak} MB`)

    await page.locator('.app-main:not(.app-main--side)').evaluate((el) => {
      el.scrollTop = 0
    })
    await page.locator('.page-view-button').click()
    const t = Date.now()
    await page.locator('.view-panel-body').first().getByLabel('Picture', { exact: true }).selectOption({ label: 'Cover' })
    const firstShown = await untilShown(page)
    note(`Cover chosen: the first screen's pictures shown in ${firstShown} ms (${Date.now() - t} ms with the gesture)`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(1500)
    const cover = await memory(app, page)
    note(`Shelf at Cover, top: ${JSON.stringify(cover)}`)

    const coverScroll = await peakWhile(app, page, scrollThrough(page, pace))
    note(`scroll at Cover: ${JSON.stringify(coverScroll.result)}, peak ${coverScroll.peak} MB`)
    const endShown = await untilShown(page)
    note(`at the end, its pictures shown ${endShown} ms after the scroll stopped`)
    await page.waitForTimeout(1500)
    const end = await memory(app, page)
    note(`Shelf at Cover, end: ${JSON.stringify(end)}`)

    // Each card asked for its picture's copy as it passed (part 4b): the copies drawn by now, and when the last is.
    const copiesDir = join(ws.dir, 'userdata', CARD_THUMBS_DIR)
    const copyCount = () => (existsSync(copiesDir) ? readdirSync(copiesDir).filter((n) => n.endsWith('.webp')).length : 0)
    const drawnAtEnd = copyCount()
    const drawing = Date.now()
    // A card asks only once its lazy picture has loaded, and a scroll at 2,400 px a second passes some before they do, so
    // the count can settle under CARDS (54 short on the Mac, 2026-12-18; #1676). The wait ends when it stops growing for 15 s.
    let last = copyCount()
    let steady = Date.now()
    while (copyCount() < CARDS && Date.now() - drawing < 5 * 60_000 && Date.now() - steady < 15_000) {
      await page.waitForTimeout(500)
      if (copyCount() !== last) {
        last = copyCount()
        steady = Date.now()
      }
    }
    note(`copies: ${drawnAtEnd} drawn when the scroll ended; ${copyCount()} after ${Math.round((Date.now() - drawing) / 1000)} s more`)
    const drawn = await memory(app, page)
    note(`Shelf at Cover, copies drawn: ${JSON.stringify(drawn)}`)

    // `PROBE_TRACE` names a file for a trace of this second scroll (chrome://tracing, or Perfetto).
    const trace = process.env['PROBE_TRACE']
    if (trace !== undefined)
      await app.evaluate(({ contentTracing }) =>
        contentTracing.startRecording({
          included_categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'gpu', 'v8', 'toplevel'],
        }),
      )
    const again = await peakWhile(app, page, scrollThrough(page, pace))
    if (trace !== undefined) await app.evaluate(({ contentTracing }, path) => contentTracing.stopRecording(path), trace)
    note(`scroll at Cover, again: ${JSON.stringify(again.result)}, peak ${again.peak} MB`)
    await page.waitForTimeout(3000)
    const settled = await memory(app, page)
    note(`Shelf at Cover, 3 s after: ${JSON.stringify(settled)}`)
    // What of that the window gives back when the system runs short: decoded pictures are kept only while memory allows.
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Memory.simulatePressureNotification', { level: 'critical' })
    await page.waitForTimeout(3000)
    const pressed = await memory(app, page)
    note(`Shelf at Cover, after a pressure signal: ${JSON.stringify(pressed)}`)

    mkdirSync(outDir, { recursive: true })
    const file = join(outDir, `card-pictures-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
    writeFileSync(
      file,
      JSON.stringify(
        { photos, pace, home, none, noneScroll, firstShown, cover, coverScroll, endShown, end, drawnAtEnd, drawn, again, settled, pressed, log },
        null,
        2,
      ),
    )
    note(`written: ${file}`)
  } finally {
    await ws.close()
  }
})

// The Graph's settings panel is frosted from the first frame of its opening
// (TASKS.md, Graph, 01a200e2; a recording of 2026-11-22: the dots showed
// sharp behind the panel's rows, and the blur landed 283 ms later). Its
// backdrop filter frosts nothing inside a view fade's pictures (D45), which
// carry it into and out of the graph, nor under the first build's fade, an
// opacity on `.graph-view`. For those 280 ms the panel draws its frost
// itself (graph.css, `.graph-controls::before`).
//
// Read from pixels with every animation paused 100 ms into the fade: the
// panel's rows hidden, so what shows inside its box is the glass alone, and
// how much it varies from pixel to pixel says whether the scene's dots come
// through sharp. Measured on 2026-11-22 before the fix: 0.9 to 1.4 inside a
// fade, 0.00 at rest, 1.9 with no filter at all. The scene under the panel
// is checked to be there, so a pass is never an empty canvas.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { waitForGraph } from './graph.js'
import { colourDistance, type Rgb } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-22 Sun 09:00]'
const id = (n: number) => `gg000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const drawer = (i: string) => `:PROPERTIES:\n:ID: ${i}\n:CREATED: ${STAMP}\n:END:\n`
const N = 400
let rows = ''
for (let i = 1; i <= N; i++) {
  const a = (i % N) + 1
  const b = ((i * 7) % N) + 1
  rows += `*** Node ${i} [[id:${id(a)}][Node ${a}]] [[id:${id(b)}][Node ${b}]]\n${drawer(id(i))}`
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

/** How much a screenshot varies: the mean step, over every channel, between each pixel and the one to its left. */
async function grain(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = canvas.getContext('2d')!
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    let sum = 0
    let n = 0
    for (let y = 0; y < bitmap.height; y++) {
      for (let x = 1; x < bitmap.width; x++) {
        const i = (y * bitmap.width + x) * 4
        for (let c = 0; c < 3; c++) sum += Math.abs(d[i + c]! - d[i + c - 4]!)
        n++
      }
    }
    return sum / n
  }, png.toString('base64'))
}

/** A screenshot's mean colour. */
async function meanColour(page: Page, png: Buffer): Promise<Rgb> {
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = canvas.getContext('2d')!
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    const sum = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (d[i + c] ?? 0)
    const n = d.length / 4
    return [sum[0]! / n, sum[1]! / n, sum[2]! / n] as const
  }, png.toString('base64'))
}

const probeCss = (page: Page, text: string) => page.evaluate((text) => {
  let el = document.getElementById('glass-probe')
  if (el === null) { el = document.createElement('style'); el.id = 'glass-probe'; document.head.appendChild(el) }
  el.textContent = text
}, text)

/** Waits for the view's fade, or the graph's first build's, and pauses every animation 100 ms into it. */
async function pauseInFade(page: Page, which: 'view' | 'first build'): Promise<void> {
  await page.waitForFunction((which) => document.getAnimations().some((a) => {
    const e = a.effect as KeyframeEffect | null
    return which === 'view'
      ? e?.pseudoElement === '::view-transition-group(main-view)'
      : (a as CSSAnimation).animationName === 'aleph-fade-in' && (e?.target as Element | null)?.classList.contains('graph-view') === true
  }), which, { polling: 'raf', timeout: 15_000 })
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      // A scroll-driven animation keeps no time to set.
      if (!(a.timeline instanceof DocumentTimeline)) continue
      a.pause()
      a.currentTime = 100
    }
  })
}

/** The panel's glass, its rows hidden, and the scene under it with the panel gone. */
async function panel(page: Page): Promise<{ glass: number; scene: number }> {
  const box = (await page.locator('.graph-controls').boundingBox())!
  const clip = { x: box.x + 8, y: box.y + 8, width: box.width - 16, height: Math.min(box.height - 16, 200) }
  await probeCss(page, '.graph-controls > * { visibility: hidden !important; }')
  await page.waitForTimeout(50)
  const glass = await grain(page, await page.screenshot({ clip }))
  // The panel's frost while it fades is its own ::before and ::after.
  await probeCss(page, '.graph-controls, .graph-controls::before, .graph-controls::after { visibility: hidden !important; }')
  await page.waitForTimeout(50)
  const scene = await grain(page, await page.screenshot({ clip }))
  await probeCss(page, '')
  return { glass, scene }
}

const resume = (page: Page) => page.evaluate(() => { for (const a of document.getAnimations()) if (a.timeline instanceof DocumentTimeline) a.play() })
const sidebar = (page: Page, label: string) => page.locator('.sidebar-item-label', { hasText: label }).first()

for (const theme of ['light', 'dark'] as const) {
  test(`the graph's panel is frosted from the first frame of each opening, in the ${theme} theme`, async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      await page.waitForTimeout(300)

      // The first open: the first build fades in. The layout runs on while
      // the fades are paused, so the scene spreads under the panel.
      await sidebar(page, 'Graph').click()
      await pauseInFade(page, 'first build')
      await waitForGraph(page)
      await page.waitForTimeout(2000)
      const first = await panel(page)
      await resume(page)
      await page.waitForTimeout(1500)

      // At rest: the live glass, the reference.
      const rest = await panel(page)
      // The frost the panel draws for a fade, against the live one it hands
      // over to as the fade ends: the same colour, so the hand-off doesn't show.
      const box = (await page.locator('.graph-controls').boundingBox())!
      const clip = { x: box.x + 8, y: box.y + 8, width: box.width - 16, height: Math.min(box.height - 16, 200) }
      await probeCss(page, '.graph-controls > * { visibility: hidden !important; }')
      await page.waitForTimeout(50)
      const live = await meanColour(page, await page.screenshot({ clip }))
      await probeCss(page, '.graph-controls > * { visibility: hidden !important; } .graph-controls::before, .graph-controls::after { visibility: visible !important; }')
      await page.waitForTimeout(50)
      const drawn = await meanColour(page, await page.screenshot({ clip }))
      await probeCss(page, '')
      const handOff = colourDistance(live, drawn)

      // Out of the graph, then back into the kept scene: the view's fade
      // pictures the panel each way.
      // The old picture is fixed as the fade starts: the rows are hidden
      // before it, and only the glass is read.
      await probeCss(page, '.graph-controls > * { visibility: hidden !important; }')
      await sidebar(page, 'Notebook').click()
      await pauseInFade(page, 'view')
      const out = { glass: (await panel(page)).glass }
      await resume(page)
      await page.waitForTimeout(800)
      await sidebar(page, 'Graph').click()
      await pauseInFade(page, 'view')
      const into = await panel(page)
      await resume(page)

      const report = JSON.stringify({ first, rest, out, into, live, drawn, handOff })
      if (process.env.GLASS_REPORT) console.log(theme, report)
      expect(rest.scene, `the scene reaches under the panel: ${report}`).toBeGreaterThan(1)
      expect(first.scene, report).toBeGreaterThan(0.5)
      expect(into.scene, report).toBeGreaterThan(0.5)
      expect(rest.glass, report).toBeLessThan(0.1)
      for (const fade of [first, out, into]) expect(fade.glass, report).toBeLessThan(0.3)
      // About 0.02 is as little as the eye tells apart side by side.
      expect(handOff, report).toBeLessThan(0.02)
    } finally {
      await ws.close()
    }
  })
}

// A fade between two sections that are not the graph, once the graph has
// been opened and is kept hidden: its panel's frost (`::before`, `::after`)
// is set `visibility: visible` for a fade, and a visible descendant of a
// hidden keeper still paints. A rectangle the panel's size showed in the
// window's top right for the 280 ms (a recording of 2026-12-07). Read from
// pixels in the paused fade: the box where the hidden panel sits, with and
// without the frost's two layers.
for (const theme of ['light', 'dark'] as const) {
  test(`a fade between two other sections shows nothing where the kept graph's panel sits, in the ${theme} theme`, async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await sidebar(page, 'Graph').click()
      await waitForGraph(page)
      await page.waitForTimeout(1500)
      await sidebar(page, 'Notebook').click()
      await page.waitForTimeout(1000)
      await expect(page.locator('.graph-keeper')).toHaveAttribute('data-showing', 'false')

      const box = await page.locator('.graph-controls').boundingBox()
      if (box === null) throw new Error('the kept graph has no panel to read')
      const clip = { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 200) }
      await sidebar(page, 'Calendar').click()
      await pauseInFade(page, 'view')
      const withFrost = await meanColour(page, await page.screenshot({ clip }))
      await probeCss(page, '.graph-controls::before, .graph-controls::after { visibility: hidden !important; }')
      await page.waitForTimeout(50)
      const without = await meanColour(page, await page.screenshot({ clip }))
      await probeCss(page, '')
      await resume(page)
      const shown = colourDistance(withFrost, without)
      if (process.env.GLASS_REPORT) console.log(theme, JSON.stringify({ withFrost, without, shown }))
      expect(shown, `the frost of the hidden panel paints in the fade: ${JSON.stringify({ withFrost, without })}`).toBeLessThan(0.005)
    } finally {
      await ws.close()
    }
  })
}

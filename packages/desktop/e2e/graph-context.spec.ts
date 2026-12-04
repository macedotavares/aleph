// The Graph's WebGL context lost and restored (GraphView's onContextLost and
// onContextRestored). A whole layout runs on the GPU, so a lost context ends
// it where the window's copy last read it; the restore rebuilds the layer and
// the scene draws again, with the "Laying out" badge gone. The loss comes
// from the WEBGL_lose_context extension, which Chromium offers on the
// graph's canvas. Held before GraphView.tsx is split.

import { expect, test, type Page } from '@playwright/test'
import { waitForGraph, waitForSettled } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `ad000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const name = (n: number) => String(n)
const N = 600
let rows = ''
for (let i = 1; i <= N; i++) {
  const a = (i % N) + 1
  const b = ((i * 7) % N) + 1
  rows += `*** Stall ${name(i)} [[id:${id(a)}][Stall ${name(a)}]] [[id:${id(b)}][Stall ${name(b)}]]\n${drawer(id(i))}`
}
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

const settling = (page: Page) =>
  page.evaluate(() => {
    const view = document.querySelector<HTMLElement & { __graphNow?: () => { settling: boolean } }>('.graph-view')
    return view?.__graphNow?.().settling ?? false
  })

/** The pixels of the graph's left part that differ from its corner, the background. */
async function inkCount(page: Page): Promise<number> {
  const view = await page.locator('canvas.graph-canvas').boundingBox()
  if (view === null) throw new Error('the graph has no canvas')
  const clip = { x: Math.ceil(view.x), y: Math.ceil(view.y) + 80, width: Math.floor(view.width) - 460, height: Math.floor(view.height) - 160 }
  const png = await page.screenshot({ clip, scale: 'device', animations: 'disabled' })
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = canvas.getContext('2d')
    if (g === null) return 0
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    let count = 0
    for (let p = 0; p < d.length; p += 4) {
      const off = Math.abs((d[p] ?? 0) - (d[0] ?? 0)) + Math.abs((d[p + 1] ?? 0) - (d[1] ?? 0)) + Math.abs((d[p + 2] ?? 0) - (d[2] ?? 0))
      if (off > 24) count++
    }
    return count
  }, png.toString('base64'))
}

test('a WebGL context lost during a layout ends the run, and restored, the scene draws again with the badge gone', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)

    const offered = await page.evaluate(() => {
      const gl = document.querySelector<HTMLCanvasElement>('canvas.graph-gl')?.getContext('webgl2')
      return gl?.getExtension('WEBGL_lose_context') != null
    })
    expect(offered).toBe(true)

    // The first layout names itself in the badge once it has run a moment;
    // the context goes while that run is under way.
    await expect(page.locator('.graph-stats-laying-out')).toBeVisible({ timeout: 15_000 })
    expect(await settling(page)).toBe(true)
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.graph-gl')
      canvas?.addEventListener('webglcontextlost', () => Reflect.set(window, '__lost', true))
      canvas?.addEventListener('webglcontextrestored', () => Reflect.set(window, '__restored', true))
      // A lost context hands out no extensions: the handle is kept from before the loss.
      const lose = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')
      Reflect.set(window, '__lose', lose)
      lose?.loseContext()
    })
    // The lost event has run (the view's handler comes first, it was added at the build).
    await expect.poll(() => page.evaluate(() => Reflect.get(window, '__lost') === true)).toBe(true)
    // Nothing of the GPU's drawing is left on the canvas while it is lost.
    const whileLost = await inkCount(page)

    // Restored: the run has ended where it stood, the badge is gone.
    await page.evaluate(() => {
      const lose = Reflect.get(window, '__lose') as WEBGL_lose_context | undefined
      lose?.restoreContext()
    })
    await expect.poll(() => page.evaluate(() => Reflect.get(window, '__restored') === true), { timeout: 10_000 }).toBe(true)
    await expect.poll(() => settling(page), { timeout: 10_000 }).toBe(false)
    await expect(page.locator('.graph-stats-laying-out')).toHaveCount(0)

    // The scene draws again: the nodes are on the canvas, and they stay put.
    const scene = await waitForSettled(page)
    expect(scene.nodes.length).toBe(N)
    await expect.poll(() => inkCount(page), { timeout: 10_000 }).toBeGreaterThan(whileLost * 3)
  } finally {
    await ws.close()
  }
})

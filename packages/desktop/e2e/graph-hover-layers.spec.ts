// Hovering a node in a big graph, zoomed in.
//
// Filed 2026-09-30: every hover glitched, and parts of the graph blanked out.
// Each node and edge faded its own opacity into the highlight, and Chromium
// gave every fading element a GPU layer: 2,180 on a real workspace, which at
// full zoom ran it out of tile memory, so whole parts of the graph stopped
// drawing. The highlight now fades two veils and nothing else; this holds
// the layer count down while it does.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const id = (n: number) => `cc000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const drawer = (i: string) => `:PROPERTIES:\n:ID: ${i}\n:CREATED: ${STAMP}\n:END:\n`
const N = 300
let rows = ''
for (let i = 1; i <= N; i++) {
  const a = (i % N) + 1
  const b = ((i * 7) % N) + 1
  rows += `*** Node ${i} [[id:${id(a)}][Node ${a}]] [[id:${id(b)}][Node ${b}]]  :t:\n${drawer(id(i))}`
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

test('hovering nodes zoomed in keeps the graph on a handful of GPU layers', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await expect(page.locator('[data-graph-node]').first()).toBeVisible()
    await page.waitForTimeout(2500) // the layout settles

    const svg = (await page.locator('.graph-svg').boundingBox())!
    await page.mouse.move(svg.x + svg.width / 2, svg.y + svg.height / 2)
    // In to 4x, where the nodes on screen are at their largest that was
    // first measured (the zoom went no further then).
    await page.keyboard.down('Control')
    for (let i = 0; i < 40; i++) {
      const k = await page.evaluate(() => {
        const g = document.querySelector('.graph-svg > g')!
        return Number(/scale\(([\d.e-]+)/.exec(g.getAttribute('transform') ?? '')?.[1] ?? 1)
      })
      if (k >= 4) break
      await page.mouse.wheel(0, -50)
    }
    await page.keyboard.up('Control')
    await page.waitForTimeout(500)

    const cdp = await page.context().newCDPSession(page)
    let maxLayers = 0
    cdp.on('LayerTree.layerTreeDidChange', (e: { layers?: unknown[] }) => {
      maxLayers = Math.max(maxLayers, e.layers?.length ?? 0)
    })
    await cdp.send('LayerTree.enable')

    const points = await page.evaluate(() => {
      const out: { x: number; y: number }[] = []
      for (const c of document.querySelectorAll('.graph-node .graph-node-disc')) {
        const r = c.getBoundingClientRect()
        const x = r.left + r.width / 2
        const y = r.top + r.height / 2
        if (x > 300 && x < window.innerWidth - 300 && y > 120 && y < window.innerHeight - 60) out.push({ x, y })
      }
      return out.slice(0, 8)
    })
    expect(points.length).toBeGreaterThan(0)
    // Long enough on each for the highlight to come in (it waits 120ms for
    // the pointer to settle) and its fade to run.
    for (const p of points) {
      await page.mouse.move(p.x, p.y, { steps: 4 })
      await page.waitForTimeout(350)
    }
    await page.waitForTimeout(300)
    // At rest the window has ~16, and the hover's fading veils add a few.
    // A fade per element puts one layer on each node and edge on screen,
    // hundreds here, and nodes above a fading veil without its span
    // (graph.css) take one each, over a hundred on showoff.org.
    expect(maxLayers).toBeLessThan(30)
  } finally {
    await ws.close()
  }
})

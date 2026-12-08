// The graph's frames, zooming and hovering in a big graph.
//
// The SVG graph repainted every element on a zoom frame, and on a
// large workspace's graph a zoom ran at a p95 of 34 ms at 1× and 84 ms at 16× (the
// baseline of 2026-10-15, docs/plans/graph-canvas.md). Its hover fades once
// put a GPU layer on every element and ran Chromium out of tile memory
// (2026-09-30); this spec was the layer count's guard. The graph is drawn
// on one canvas now, and this holds its frames to the budget: a zoom burst
// and a round of hover hops on 300 nodes each keep a p95 frame within 1 ms
// of the same page at rest, measured in the run (18 ms at the least), and no
// frame runs past 100 ms. The hidden window's frame clock alone ran at a p95
// of 18.4 ms on some runs, locked screen or not, past a fixed 18 (your
// answer, 2026-10-18: the budget follows the page at rest).

import { expect, test, type Page } from '@playwright/test'
import { graphScene, waitForGraph, zoomTo } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const { drawer } = madeAt(STAMP)
const id = (n: number) => `cc000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const N = 300
let rows = ''
for (let i = 1; i <= N; i++) {
  const a = (i % N) + 1
  const b = ((i * 7) % N) + 1
  rows += `*** Node ${i} [[id:${id(a)}][Node ${a}]] [[id:${id(b)}][Node ${b}]]  :t:\n${drawer(id(i))}`
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

// The intervals between animation frames over `ms`, sampled in the page.
function frames(page: Page, ms: number): Promise<number[]> {
  return page.evaluate((ms) => new Promise<number[]>((resolve) => {
    const out: number[] = []
    let last = performance.now()
    const end = last + ms
    function sample(now: number) {
      out.push(now - last)
      last = now
      if (now < end) requestAnimationFrame(sample)
      else resolve(out)
    }
    requestAnimationFrame(sample)
  }), ms)
}

function p95(t: number[]): number {
  const s = [...t].sort((a, b) => a - b)
  return present(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))])
}

test('a zoom burst and hover hops on 300 nodes keep their frames in budget', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await page.waitForTimeout(2500) // the layout settles

    const canvas = present((await page.locator('.graph-canvas').boundingBox()))
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2)
    // The page at rest, for the budget: what the frame clock gives with
    // nothing to draw.
    const idle = p95(await frames(page, 2000))
    const budget = Math.max(18, idle + 1)
    // In to the limit and back out, as fast as the input comes.
    await page.keyboard.down('Control')
    const zooming = frames(page, 3000)
    for (let i = 0; i < 24; i++) await page.mouse.wheel(0, -50)
    for (let i = 0; i < 24; i++) await page.mouse.wheel(0, 50)
    await page.keyboard.up('Control')
    const zoom = await zooming
    expect(zoom.length).toBeGreaterThan(60)
    expect(p95(zoom), `zoom p95 of ${zoom.length} frames, at rest ${idle.toFixed(1)}`).toBeLessThan(budget)
    expect(Math.max(...zoom)).toBeLessThan(100)

    // In to 4x, and from node to node, long enough on each for the
    // highlight to come in (it waits 120 ms for the pointer to settle) and
    // its fade to run.
    await zoomTo(page, 4)
    const [vw, vh] = await page.evaluate(() => [innerWidth, innerHeight])
    const points = (await graphScene(page)).nodes
      .filter(n => !n.hidden && n.sx > 300 && n.sx < vw - 300 && n.sy > 120 && n.sy < vh - 60)
      .slice(0, 8)
    expect(points.length).toBeGreaterThan(0)
    const hovering = frames(page, points.length * 350 + 400)
    for (const p of points) {
      await page.mouse.move(p.sx, p.sy, { steps: 4 })
      await page.waitForTimeout(350)
    }
    const hover = await hovering
    expect(p95(hover), `hover p95 of ${hover.length} frames, at rest ${idle.toFixed(1)}`).toBeLessThan(budget)
    expect(Math.max(...hover)).toBeLessThan(100)
  } finally {
    await ws.close()
  }
})

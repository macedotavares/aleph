// The graph's labels as the camera zooms in (TASKS.md, 2026-10-01).
//
// Zooming in stretches the space between nodes while a label keeps a screen
// size of 11-14px, and each label fades in at the zoom from which it has
// room (lib/graph-labels.ts). This holds the drawing to that model: at every
// zoom, no two labels on screen overlap, none is outside 11-14px, and more
// of the nodes on screen show theirs the further in the camera goes.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-01 Thu 09:00]'
const id = (n: number) => `cd000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const drawer = (i: string) => `:PROPERTIES:\n:ID: ${i}\n:CREATED: ${STAMP}\n:END:\n`
const N = 160
let rows = ''
for (let i = 1; i <= N; i++) {
  const a = (i % N) + 1
  const b = ((i * 7) % N) + 1
  // Long enough to wrap: the placement has to account for a second line.
  rows += `*** Entry ${i} about the long walk home [[id:${id(a)}][Entry ${a}]] [[id:${id(b)}][Entry ${b}]]  :t:\n${drawer(id(i))}`
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

// The labels on screen, their boxes and font sizes, and how many nodes are
// on screen with them.
async function onScreen(page: Page) {
  return page.evaluate(() => {
    const inView = (r: DOMRect) => r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight
    const labels: { left: number; right: number; top: number; bottom: number; px: number }[] = []
    let nodes = 0
    for (const g of document.querySelectorAll<SVGGElement>('.graph-node')) {
      const disc = g.querySelector('.graph-node-disc')!.getBoundingClientRect()
      if (!inView(disc)) continue
      nodes++
      const t = g.querySelector<SVGTextElement>('.graph-node-label')!
      const cs = getComputedStyle(t)
      if (cs.display === 'none' || Number(cs.opacity) < 0.05) continue
      const r = t.getBoundingClientRect()
      const px = parseFloat(cs.fontSize) * Math.abs(t.getScreenCTM()!.a)
      labels.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, px })
    }
    return { labels, nodes }
  })
}

const zoomOf = (page: Page) =>
  page.evaluate(() => {
    const g = document.querySelector('.graph-svg > g')!
    return Number(/scale\(([\d.e-]+)/.exec(g.getAttribute('transform') ?? '')?.[1] ?? 1)
  })

test('labels on screen never overlap, and more show as the camera zooms in', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await expect(page.locator('[data-graph-node]').first()).toBeVisible()
    await page.waitForTimeout(3000) // the layout settles and the labels are placed

    // The whole layout on screen, now that it has spread out.
    await page.locator('.graph-controls-action', { hasText: 'Zoom to fit' }).click()
    await page.waitForTimeout(400)
    const svg = (await page.locator('.graph-svg').boundingBox())!
    await page.mouse.move(svg.x + svg.width * 0.6, svg.y + svg.height / 2)
    const share: number[] = []
    for (let step = 0; step < 5; step++) {
      const { labels, nodes } = await onScreen(page)
      share.push(labels.length / Math.max(1, nodes))
      for (const l of labels) {
        expect(l.px).toBeGreaterThan(10.9)
        expect(l.px).toBeLessThan(14.1)
      }
      for (let a = 0; a < labels.length; a++) {
        for (let b = a + 1; b < labels.length; b++) {
          const A = labels[a]!
          const B = labels[b]!
          const overlap = A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1
          expect(overlap, `two labels overlap at zoom ${await zoomOf(page)}`).toBe(false)
        }
      }
      // Twice as close each step.
      await page.keyboard.down('Control')
      for (let i = 0; i < 2; i++) await page.mouse.wheel(0, -50)
      await page.keyboard.up('Control')
      await page.waitForTimeout(400)
    }
    // Of the nodes on screen, a larger share shows its label further in.
    expect(share.at(-1)!).toBeGreaterThan(share[0]!)
  } finally {
    await ws.close()
  }
})

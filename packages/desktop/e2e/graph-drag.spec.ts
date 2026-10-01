// Dragging a graph node fast.
//
// Filed 2026-09-26: the tooltip flashed in and out, and the node and its
// edges dropped to their inactive colour for a moment before going back to
// accent. The node follows the pointer a tick behind, so a fast drag slipped
// off it and the hover handlers fired over and over.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-25 Thu 09:00]'
const id = (n: number) => `aa000000-0000-4000-a000-0000000009${String(n).padStart(2, '0')}`
const drawer = (i: string) => `:PROPERTIES:\n:ID: ${i}\n:CREATED: ${STAMP}\n:END:\n`
let rows = ''
for (let i = 1; i <= 6; i++) rows += `*** N${i} [[id:${id((i % 6) + 1)}][N${(i % 6) + 1}]]\n${drawer(id(i))}`
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

test('a node dragged fast keeps its highlight, and its tooltip waits for the release', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    const node = page.locator('[data-graph-node]').first()
    await expect(node).toBeVisible()
    await page.waitForTimeout(2500) // the layout settles
    const nodeId = await node.getAttribute('data-graph-node')
    await page.evaluate((watched) => {
      const w = window as unknown as { __log: string[] }
      w.__log = []
      new MutationObserver((muts) => {
        for (const m of muts) {
          const el = m.target as Element
          if (m.type === 'attributes' && el.getAttribute?.('data-graph-node') === watched) {
            w.__log.push(el.classList.contains('is-highlighted') ? 'on' : 'off')
          }
          if (m.type === 'childList') {
            for (const n of m.addedNodes) if ((n as Element).classList?.contains('graph-tooltip')) w.__log.push('tip+')
          }
        }
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    }, nodeId)

    const box = (await node.locator('circle').boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.waitForTimeout(300)
    await page.evaluate(() => { (window as unknown as { __log: string[] }).__log = [] })
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(x + i * 25, y + i * 10)
    await page.waitForTimeout(300)
    const during = await page.evaluate(() => (window as unknown as { __log: string[] }).__log.slice())
    expect(during).not.toContain('off')
    expect(during).not.toContain('tip+')
    await page.mouse.up()
    await expect(page.locator('.graph-tooltip')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

// Filed 2026-10-01: holding a node still sent its neighbours flying about,
// and a drag left them wiggling after the release. A press moves nothing
// now, and a drag carries each neighbour a share of the way (here half:
// every node of the ring has two links), easing in without overshoot.
const positions = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const out: Record<string, [number, number]> = {}
    for (const g of document.querySelectorAll('[data-graph-node]')) {
      const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(g.getAttribute('transform') ?? '')
      if (m) out[g.getAttribute('data-graph-node')!] = [Number(m[1]), Number(m[2])]
    }
    return out
  })

test('a press moves nothing, and a drag carries each neighbour half the way without overshoot', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    const node = page.locator(`[data-graph-node="${id(1)}"]`)
    await expect(node).toBeVisible()
    await page.waitForTimeout(2500) // the layout settles
    const neighbours = [id(2), id(6)]
    const others = [id(3), id(4), id(5)]

    const box = (await node.locator('circle').boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.waitForTimeout(300)
    const before = await positions(page)
    await page.mouse.down()
    await page.waitForTimeout(800)
    const held = await positions(page)
    for (const [k, p] of Object.entries(before)) {
      expect(Math.hypot(held[k]![0] - p[0], held[k]![1] - p[1]), `${k} moved under a press`).toBeLessThan(0.01)
    }
    await page.mouse.up()
    await page.waitForTimeout(400)

    // Sample the neighbours' distance from where they started, every frame.
    const trace = page.evaluate((ids) => new Promise<Record<string, number[]>>(res => {
      const out: Record<string, number[]> = {}
      const start: Record<string, [number, number]> = {}
      const read = (k: string) => {
        const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(document.querySelector(`[data-graph-node="${k}"]`)!.getAttribute('transform') ?? '')!
        return [Number(m[1]), Number(m[2])] as [number, number]
      }
      for (const k of ids) { start[k] = read(k); out[k] = [] }
      const end = performance.now() + 1500
      const tick = (t: number) => {
        for (const k of ids) { const p = read(k); out[k]!.push(Math.hypot(p[0] - start[k]![0], p[1] - start[k]![1])) }
        if (t < end) requestAnimationFrame(tick); else res(out)
      }
      requestAnimationFrame(tick)
    }), neighbours)
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(x + i * 10, y + i * 4)
    await page.mouse.up()
    const paths = await trace
    const after = await positions(page)

    const moved = (k: string) => Math.hypot(after[k]![0] - before[k]![0], after[k]![1] - before[k]![1])
    const dragged = moved(id(1))
    expect(dragged).toBeGreaterThan(20)
    for (const k of neighbours) {
      expect(Math.abs(moved(k) - dragged / 2)).toBeLessThan(1)
      expect(Math.max(...paths[k]!)).toBeLessThan(dragged / 2 + 0.5)
    }
    for (const k of others) expect(moved(k)).toBeLessThan(0.01)
    // At rest well before the trace ended.
    for (const k of neighbours) {
      const tail = paths[k]!.slice(-20)
      expect(Math.max(...tail) - Math.min(...tail)).toBeLessThan(0.01)
    }
  } finally {
    await ws.close()
  }
})

test('a middle-button drag pans the graph, from a node too', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    const node = page.locator(`[data-graph-node="${id(1)}"]`)
    await expect(node).toBeVisible()
    await page.waitForTimeout(2500)
    const before = await positions(page)
    const box = (await node.locator('circle').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down({ button: 'middle' })
    for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width / 2 + i * 10, box.y + box.height / 2 + i * 5)
    await page.mouse.up({ button: 'middle' })
    await page.waitForTimeout(300)
    const after = (await node.locator('circle').boundingBox())!
    // The node rode the camera across the screen, and stayed where it was
    // in the layout.
    expect(after.x - box.x).toBeGreaterThan(80)
    expect(after.y - box.y).toBeGreaterThan(40)
    const now = await positions(page)
    for (const [k, p] of Object.entries(before)) {
      expect(Math.hypot(now[k]![0] - p[0], now[k]![1] - p[1])).toBeLessThan(0.01)
    }
  } finally {
    await ws.close()
  }
})

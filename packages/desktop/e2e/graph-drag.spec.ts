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

// Filed 2026-10-01, twice: holding a node still sent its neighbours flying
// about; then, once the drag stopped touching the simulation, it stopped
// reaching anything else, and a node could be dropped on top of another.
// Now the simulation runs during a drag, anchored: a press still moves
// nothing, the drag tugs past the node itself, collision keeps nodes off
// each other, and everything is at rest soon after the release.
const positions = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const out: Record<string, [number, number]> = {}
    for (const g of document.querySelectorAll('[data-graph-node]')) {
      const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(g.getAttribute('transform') ?? '')
      if (m) out[g.getAttribute('data-graph-node')!] = [Number(m[1]), Number(m[2])]
    }
    return out
  })

test('a press moves nothing, a drag reaches past the node, and a drop on another node overlaps nothing', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    const node = page.locator(`[data-graph-node="${id(1)}"]`)
    await expect(node).toBeVisible()
    await page.waitForTimeout(2500) // the layout settles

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

    // Drag N1 onto its neighbour N2 and drop it right there.
    const n2 = (await page.locator(`[data-graph-node="${id(2)}"] circle`).boundingBox())!
    const tx = n2.x + n2.width / 2
    const ty = n2.y + n2.height / 2
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(x + ((tx - x) * i) / 12, y + ((ty - y) * i) / 12)
    await page.mouse.up()
    await page.waitForTimeout(2000) // the simulation cools and re-pins

    const after = await positions(page)
    const moved = (k: string) => Math.hypot(after[k]![0] - before[k]![0], after[k]![1] - before[k]![1])
    expect(moved(id(1))).toBeGreaterThan(10)
    // The drag reached past the dragged node itself.
    const others = [2, 3, 4, 5, 6].filter(n => moved(id(n)) > 1)
    expect(others.length).toBeGreaterThan(0)
    // Nothing rests on another node: the drop landed on N2, and collision
    // pushed it out from under.
    const ids = Object.keys(after)
    for (let a = 0; a < ids.length; a++) {
      for (let b = a + 1; b < ids.length; b++) {
        const A = after[ids[a]!]!
        const B = after[ids[b]!]!
        expect(Math.hypot(A[0] - B[0], A[1] - B[1]), `${ids[a]} rests on ${ids[b]}`).toBeGreaterThan(8)
      }
    }
    // And everything is at rest: two reads apart agree.
    await page.waitForTimeout(300)
    const later = await positions(page)
    for (const k of ids) {
      expect(Math.hypot(later[k]![0] - after[k]![0], later[k]![1] - after[k]![1])).toBeLessThan(0.05)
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

test('any vertical scroll zooms; a horizontal-dominant one pans sideways', async () => {
  // The way Obsidian reads a graph: wheel and two-finger swipe alike zoom
  // around the pointer, and panning is dragging. A notched wheel (whole
  // 120-unit ticks, integer delta) zooms per notch; continuous input zooms
  // by its pixels; a scroll that is mostly horizontal pans, which keeps the
  // wheel tilt and Shift+scroll useful.
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await expect(page.locator('[data-graph-node]').first()).toBeVisible()
    await page.waitForTimeout(2000)
    const camera = () =>
      page.evaluate(() => {
        const t = document.querySelector('.graph-svg > g')!.getAttribute('transform') ?? ''
        return {
          k: Number(/scale\(([\d.e-]+)/.exec(t)?.[1] ?? 1),
          x: Number(/translate\((-?[\d.e]+)/.exec(t)?.[1] ?? 0),
        }
      })
    await page.mouse.move(700, 450)

    const rest = await camera()
    // A notched mouse wheel, up: zoom in, a full notch's worth.
    await page.mouse.wheel(0, -120)
    await page.waitForTimeout(200)
    const notched = await camera()
    expect(notched.k).toBeGreaterThan(rest.k * 1.1)

    // A trackpad swipe's fractional vertical delta zooms too.
    await page.mouse.wheel(0.4, -40.5)
    await page.waitForTimeout(200)
    const swiped = await camera()
    expect(swiped.k).toBeGreaterThan(notched.k * 1.05)

    // Mostly-horizontal input pans sideways and holds the zoom.
    await page.mouse.wheel(80.5, 10.5)
    await page.waitForTimeout(200)
    const panned = await camera()
    expect(panned.k).toBeCloseTo(swiped.k, 5)
    expect(panned.x).not.toBeCloseTo(swiped.x, 1)
  } finally {
    await ws.close()
  }
})

// A node's drag is one undo step: the layout before it comes back, and redo
// puts the drag back (TASKS.md, Outliner, "Undo doesn't cover…").
test('undo puts the graph back as it was before a drag, and redo puts the drag back', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  type Pos = { nodeId: string; x: number; y: number }
  const positions = async () =>
    new Map(
      (await page.evaluate(() =>
        (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<Pos[]> } }).aleph.invoke('get_graph_positions', {}),
      )).map((p) => [p.nodeId, p] as const),
    )
  try {
    await gotoSection(page, 'Graph')
    const node = page.locator('[data-graph-node]').first()
    await expect(node).toBeVisible()
    await page.waitForTimeout(2500) // the layout settles, and saves
    const nodeId = (await node.getAttribute('data-graph-node'))!
    const before = await positions()

    const box = (await node.locator('circle').boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) await page.mouse.move(x + i * 20, y + i * 6)
    await page.mouse.up()
    await page.waitForTimeout(2500)
    const dragged = (await positions()).get(nodeId)!
    const was = before.get(nodeId)
    expect(was === undefined || Math.abs(dragged.x - was.x) > 60).toBe(true)

    await page.keyboard.press('Meta+z')
    await expect.poll(async () => {
      const now = await positions()
      return [...before].every(([id, p]) => Math.abs((now.get(id)?.x ?? NaN) - p.x) < 1) && now.size === before.size
    }, { timeout: 10_000 }).toBe(true)

    await page.keyboard.press('Meta+Shift+z')
    await expect.poll(async () => Math.abs(((await positions()).get(nodeId)?.x ?? NaN) - dragged.x) < 1, { timeout: 10_000 }).toBe(true)
  } finally {
    await ws.close()
  }
})

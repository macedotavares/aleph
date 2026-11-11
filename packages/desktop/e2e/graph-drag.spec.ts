// Dragging a graph node fast.
//
// Filed 2026-09-26: the tooltip flashed in and out, and the node and its
// edges dropped to their inactive colour for a moment before going back to
// accent. The node follows the pointer a tick behind, so a fast drag slipped
// off it and the hover handlers fired over and over.

import { expect, test, type Page } from '@playwright/test'
import { graphCamera, graphNode, waitForGraph, worldPositions } from './graph.js'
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
    const nodeId = (await waitForGraph(page)).nodes[0]!.id
    await page.waitForTimeout(2500) // the layout settles
    // Every frame: whether the node is in the highlight, and a tooltip
    // coming up.
    await page.evaluate((watched) => {
      const w = window as unknown as { __log: string[]; __stop?: () => void }
      const view = document.querySelector('.graph-view') as HTMLElement & { __graphNow: () => { nodes: { id: string; lit: boolean }[] } }
      w.__log = []
      let on = true
      let hadTip = document.querySelector('.graph-tooltip') !== null
      function sample() {
        if (!on) return
        const node = view.__graphNow().nodes.find(n => n.id === watched)
        w.__log.push(node?.lit ? 'on' : 'off')
        const hasTip = document.querySelector('.graph-tooltip') !== null
        if (hasTip && !hadTip) w.__log.push('tip+')
        hadTip = hasTip
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
      w.__stop = () => { on = false }
    }, nodeId)

    const { sx: x, sy: y } = await graphNode(page, nodeId)
    await page.mouse.move(x, y)
    await page.waitForTimeout(300)
    await expect(page.locator('.graph-tooltip')).toHaveCount(1)
    await page.evaluate(() => { (window as unknown as { __log: string[] }).__log = [] })
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(x + i * 25, y + i * 10)
    await page.waitForTimeout(300)
    const during = await page.evaluate(() => (window as unknown as { __log: string[] }).__log.slice())
    expect(during).toContain('on')
    expect(during).not.toContain('off')
    expect(during).not.toContain('tip+')
    await page.mouse.up()
    await expect(page.locator('.graph-tooltip')).toHaveCount(1)
    await page.evaluate(() => (window as unknown as { __stop: () => void }).__stop())
  } finally {
    await ws.close()
  }
})

// Filed 2026-10-01, twice: holding a node still sent its neighbours flying
// about; then, once the drag stopped touching the simulation, it stopped
// reaching anything else, and a node could be dropped on top of another.
// The simulation then ran during a drag, and its neighbours wobbled under
// the pointer the whole time (your report, 2026-11-09). Now a press moves
// nothing, a drag moves its node alone, and the release reaches past it:
// the neighbourhood settles around the drop, collision keeps nodes off each
// other, and everything is at rest soon after.
test('a press moves nothing, a drag moves its node alone, and the release settles the rest with no node on another', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await page.waitForTimeout(2500) // the layout settles

    const n1 = await graphNode(page, id(1))
    const x = n1.sx
    const y = n1.sy
    await page.mouse.move(x, y)
    await page.waitForTimeout(300)
    const before = await worldPositions(page)
    await page.mouse.down()
    await page.waitForTimeout(800)
    const held = await worldPositions(page)
    for (const [k, p] of Object.entries(before)) {
      expect(Math.hypot(held[k]![0] - p[0], held[k]![1] - p[1]), `${k} moved under a press`).toBeLessThan(0.01)
    }
    await page.mouse.up()
    await page.waitForTimeout(400)

    // Drag N1 onto its neighbour N2 and drop it right there.
    const n2 = await graphNode(page, id(2))
    const tx = n2.sx
    const ty = n2.sy
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(x + ((tx - x) * i) / 12, y + ((ty - y) * i) / 12)
    await page.waitForTimeout(400)
    // Under the drag the rest of the graph holds still.
    const dragging = await worldPositions(page)
    expect(Math.hypot(dragging[id(1)]![0] - before[id(1)]![0], dragging[id(1)]![1] - before[id(1)]![1])).toBeGreaterThan(10)
    for (const n of [2, 3, 4, 5, 6]) {
      const k = id(n)
      expect(Math.hypot(dragging[k]![0] - before[k]![0], dragging[k]![1] - before[k]![1]), `${k} moved under the drag`).toBeLessThan(0.01)
    }
    await page.mouse.up()
    await page.waitForTimeout(2000) // the simulation cools and re-pins

    const after = await worldPositions(page)
    const moved = (k: string) => Math.hypot(after[k]![0] - before[k]![0], after[k]![1] - before[k]![1])
    expect(moved(id(1))).toBeGreaterThan(10)
    // The release reached past the dragged node itself.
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
    const later = await worldPositions(page)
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
    await waitForGraph(page)
    await page.waitForTimeout(2500)
    const before = await worldPositions(page)
    const was = await graphNode(page, id(1))
    await page.mouse.move(was.sx, was.sy)
    await page.mouse.down({ button: 'middle' })
    for (let i = 1; i <= 10; i++) await page.mouse.move(was.sx + i * 10, was.sy + i * 5)
    await page.mouse.up({ button: 'middle' })
    await page.waitForTimeout(300)
    const after = await graphNode(page, id(1))
    // The node rode the camera across the screen, and stayed where it was
    // in the layout.
    expect(after.sx - was.sx).toBeGreaterThan(80)
    expect(after.sy - was.sy).toBeGreaterThan(40)
    const now = await worldPositions(page)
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
    await waitForGraph(page)
    await page.waitForTimeout(2000)
    await page.mouse.move(700, 450)

    const rest = await graphCamera(page)
    // A notched mouse wheel, up: zoom in, a full notch's worth.
    await page.mouse.wheel(0, -120)
    await page.waitForTimeout(200)
    const notched = await graphCamera(page)
    expect(notched.k).toBeGreaterThan(rest.k * 1.1)

    // A trackpad swipe's fractional vertical delta zooms too.
    await page.mouse.wheel(0.4, -40.5)
    await page.waitForTimeout(200)
    const swiped = await graphCamera(page)
    expect(swiped.k).toBeGreaterThan(notched.k * 1.05)

    // Mostly-horizontal input pans sideways and holds the zoom.
    await page.mouse.wheel(80.5, 10.5)
    await page.waitForTimeout(200)
    const panned = await graphCamera(page)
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
    const nodeId = (await waitForGraph(page)).nodes[0]!.id
    await page.waitForTimeout(2500) // the layout settles, and saves
    const before = await positions()

    const { sx: x, sy: y } = await graphNode(page, nodeId)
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

// V2 (docs/plans/v2-self-contained-workspace.md): the layout has a copy in
// the folder's `.aleph/graph-positions.json`, so with the app's data gone, as
// on a new Mac or after a move, a dragged node is where it was left.
test('a dragged node keeps its place with the app’s data gone, the folder carrying the layout', async () => {
  const ws = await launchWith(ORG)
  type Pos = { nodeId: string; x: number; y: number }
  const positions = async (page: Page) =>
    new Map(
      (await page.evaluate(() =>
        (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<Pos[]> } }).aleph.invoke('get_graph_positions', {}),
      )).map((p) => [p.nodeId, p] as const),
    )
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    const nodeId = (await waitForGraph(page)).nodes[0]!.id
    await page.waitForTimeout(2500) // the layout settles, and saves
    const { sx: x, sy: y } = await graphNode(page, nodeId)
    await page.mouse.move(x, y)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) await page.mouse.move(x + i * 20, y + i * 6)
    await page.mouse.up()
    await page.waitForTimeout(2500)
    const dragged = (await positions(page)).get(nodeId)!

    const reopened = await ws.reopen()
    await expect.poll(async () => {
      const now = (await positions(reopened)).get(nodeId)
      return now !== undefined && Math.abs(now.x - dragged.x) < 1 && Math.abs(now.y - dragged.y) < 1
    }, { timeout: 10_000 }).toBe(true)
  } finally {
    await ws.close()
  }
})

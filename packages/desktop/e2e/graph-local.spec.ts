// The local graph (EA14e, docs/plans/ea14-the-graph-at-a-million.md): the
// nodes within a few links of a focus, alone, laid out around it, every
// label readable once it rests (the answers of 2026-11-13). A node with
// more than 50 links stops the walk, drawn with the count of what it leaves
// out, and a click moves the focus there. Its places are its own: the map's
// stay as they were, on screen and in the index.

import { expect, test, type Page } from '@playwright/test'
import { graphNode, graphScene, waitForGraph, waitForSettled, worldPositions } from './graph.js'
import { centreBelow, elementInk, textInk } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-11-13 Fri 09:00]'
const { drawer } = madeAt(STAMP)
const id = (n: number) => `1c000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const F = id(1)
const A = id(2)
const B = id(3)
const C = id(4)
const D = id(5)
const H = id(6)
const E = id(7)
const E2 = id(8)
const SPOKES = 55

let spokes = ''
for (let k = 0; k < SPOKES; k++) spokes += `*** Spoke ${k + 1} of [[id:${H}][Hub]]\n${drawer(id(100 + k))}`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Command Center with [[id:${A}][Alpha]], [[id:${B}][Beta]] and [[id:${H}][Hub]]
${drawer(F)}*** Alpha before [[id:${C}][Gamma]]
${drawer(A)}*** Beta
${drawer(B)}*** Gamma before [[id:${D}][Delta]]
${drawer(C)}*** Delta
${drawer(D)}*** Hub
${drawer(H)}*** Elsewhere near [[id:${E2}][Faraway]]
${drawer(E)}*** Faraway
${drawer(E2)}${spokes}`

const row = (page: Page, label: string) => page.locator('.graph-control-row', { hasText: label })
const ids = async (page: Page) => new Set((await graphScene(page)).nodes.map(n => n.id))

/** Waits for the layout and the camera to rest: two reads apart agree. */
async function waitForRest(page: Page): Promise<void> {
  await waitForSettled(page)
  let last = (await graphScene(page)).camera
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(250)
    const scene = await graphScene(page)
    const moved = Math.abs(scene.camera.k - last.k) > 1e-4 || Math.hypot(scene.camera.x - last.x, scene.camera.y - last.y) > 0.5
    last = scene.camera
    if (!moved && !scene.settling) return
  }
}

/** A click on a node where the canvas draws it, the double click's wait let pass. */
async function clickNode(page: Page, nodeId: string): Promise<void> {
  const node = await graphNode(page, nodeId)
  await page.mouse.click(node.sx, node.sy)
  await page.waitForTimeout(400)
}

test('the local graph shows the neighbourhood alone, to its depth, a busy node counted and one click away', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForRest(page)
    const whole = (await ids(page)).size
    expect(whole).toBe(8 + SPOKES)

    // On with nothing selected: the map stays, and the card says what to do.
    await row(page, 'Local graph').click()
    await expect(page.locator('.graph-local-focus')).toHaveText('Click a node to focus on it')
    expect((await ids(page)).size).toBe(whole)

    // A click focuses: depth 2, Hub busy with 56 links, its spokes left out.
    await clickNode(page, F)
    await expect.poll(() => ids(page)).toEqual(new Set([F, A, B, H, C]))
    await expect(page.locator('.graph-local-focus')).toHaveText(/^Around Command Center/)
    await expect(page.locator('.graph-stats')).toHaveText(/^5 nodes · 4 edges/)
    await waitForRest(page)
    const hub = await graphNode(page, H)
    expect(hub.label.lines.at(-1)).toBe(`+${SPOKES}`)
    expect((await graphNode(page, F)).focused).toBe(true)
    // Every label readable once it rests.
    for (const node of (await graphScene(page)).nodes) expect([node.id, node.label.opacity]).toEqual([node.id, 1])

    // Depth 1 and 3.
    await page.locator('.segmented-option', { hasText: '1' }).click()
    await expect.poll(() => ids(page)).toEqual(new Set([F, A, B, H]))
    await page.locator('.segmented-option', { hasText: '3' }).click()
    await expect.poll(() => ids(page)).toEqual(new Set([F, A, B, H, C, D]))
    await page.locator('.segmented-option', { hasText: '2' }).click()
    await expect.poll(() => ids(page)).toEqual(new Set([F, A, B, H, C]))
    await waitForRest(page)

    // A click on the busy node moves the focus there: its spokes, and two steps through Command Center.
    await clickNode(page, H)
    await expect.poll(async () => (await ids(page)).size).toBe(1 + SPOKES + 1 + 2)
    await expect(page.locator('.graph-local-focus')).toHaveText(/^Around Hub/)
    expect((await graphNode(page, H)).label.lines.at(-1)).toBe('Hub')
    expect((await ids(page)).has(E)).toBe(false)
  } finally {
    await ws.close()
  }
})

test("a drag in the local graph leaves the map's places, on screen and in the index; off, the map as it was", async () => {
  const ws = await launchWith(ORG)
  try {
    let page = ws.page
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForRest(page)
    // The first layout's places, saved once it ends.
    await page.waitForTimeout(1500)
    const before = await worldPositions(page)
    // Every node that stands elsewhere, and how far. The index keeps a
    // place to the whole unit (`graph-kept.ts`): up to 0.71 off once read back.
    const near = (got: Record<string, [number, number]>, within = 0.5) => {
      const moved = Object.entries(before)
        .map(([node, [x, y]]) => [node, Math.hypot(present(got[node])[0] - x, present(got[node])[1] - y)] as const)
        .filter(([, d]) => !(d < within))
      expect(moved).toEqual([])
    }

    await clickNode(page, F)
    await row(page, 'Local graph').click()
    await expect.poll(() => ids(page)).toEqual(new Set([F, A, B, H, C]))
    await waitForRest(page)
    const alpha = await graphNode(page, A)
    await page.mouse.move(alpha.sx, alpha.sy)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(alpha.sx + i * 12, alpha.sy + i * 6)
    await page.mouse.up()
    await waitForRest(page)

    // Off: the map, its places as they were, Command Center selected.
    await row(page, 'Local graph').click()
    await expect.poll(async () => (await ids(page)).size).toBe(8 + SPOKES)
    near(await worldPositions(page))
    await expect.poll(async () => (await graphNode(page, F)).lit).toBe(true)

    // And in the index, as a relaunch opens it.
    page = await ws.relaunch()
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    near(await worldPositions(page), 0.75)
  } finally {
    await ws.close()
  }
})

test("the card's new rows: the switch and the depth's control stand on their words' middle, both themes", async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
  try {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await row(page, 'Local graph').click()
    await expect(row(page, 'Depth')).toBeVisible()
    const local = row(page, 'Local graph')
    const depth = row(page, 'Depth')
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.waitForTimeout(200)
      // A capital's middle, against the switch's track, the control's pill and its digit.
      const l = await textInk(page, local.locator('.graph-control-label'), 'L')
      const d = await textInk(page, depth.locator('.graph-control-label'), 'D')
      const track = await elementInk(page, local.locator('.switch'), 0)
      const pill = await elementInk(page, depth.locator('.segmented-control'), 0)
      const two = await textInk(page, depth.locator('.segmented-control'), '2')
      expect(Math.abs(centreBelow(track, l)), `${theme}: the switch`).toBeLessThanOrEqual(0.75)
      expect(Math.abs(centreBelow(pill, d)), `${theme}: the pill`).toBeLessThanOrEqual(0.75)
      expect(Math.abs(centreBelow(two, d)), `${theme}: its digit`).toBeLessThanOrEqual(0.75)
    }
  } finally {
    await page.evaluate((t) => {
      if (t === null) document.documentElement.removeAttribute('data-theme')
      else document.documentElement.setAttribute('data-theme', t)
    }, before)
    await ws.close()
  }
})

// E81: once a local graph rests, the Graph paints nothing more. Focused on a
// row whose one link is a busy hub, the local graph is the row and the hub,
// framed at zoom 2. The hub's 400 links draw it at radius 62, and a label
// can reach about 222 world units around it, where half of the window's 800
// px is 200 at that zoom: the label placement never covered the reach, and
// every frame placed again and asked for the next, for as long as the Graph
// stayed open.
test('a local graph around a busy hub goes quiet once it rests', async () => {
  const LEAF = id(2001)
  const BIG = id(2002)
  let many = ''
  for (let k = 0; k < 400; k++) many += `*** Spoke ${k + 1} of [[id:${BIG}][Big hub]]\n${drawer(id(3000 + k))}`
  const org = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Leaf near [[id:${BIG}][Big hub]]
${drawer(LEAF)}*** Big hub
${drawer(BIG)}${many}`
  const ws = await launchWith(org)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForRest(page)
    await row(page, 'Local graph').click()
    await clickNode(page, LEAF)
    await expect.poll(() => ids(page)).toEqual(new Set([LEAF, BIG]))
    await waitForRest(page)
    expect((await graphScene(page)).camera.k).toBeCloseTo(2, 2)
    await page.waitForTimeout(1500)
    const frames = await page.evaluate(async () => {
      let asked = 0
      const raf = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (cb: FrameRequestCallback) => {
        asked++
        return raf(cb)
      }
      await new Promise(done => setTimeout(done, 2000))
      window.requestAnimationFrame = raf
      return asked
    })
    expect(frames, 'frames asked for in 2 s at rest').toBe(0)
  } finally {
    await ws.close()
  }
})

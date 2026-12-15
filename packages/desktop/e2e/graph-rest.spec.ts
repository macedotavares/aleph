// The Graph at rest (EA3, docs/plans/efficiency-refactor.md; E3 in
// docs/efficiency-audit.md). The view stays mounted when you leave it, and
// its layout ran on behind the page you went to: at 100,000 blocks, minutes
// of long tasks in every gesture after it. Hidden, the layout stops where it
// stands and nothing is painted; shown again, it goes on from there.

import { expect, test } from '@playwright/test'
import { graphScene, waitForGraph, worldPositions } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const id = (n: number) => `cd000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const N = 600
let rows = ''
for (let i = 1; i <= N; i++) {
  const a = (i % N) + 1
  const b = ((i * 7) % N) + 1
  rows += `*** Node ${i} [[id:${id(a)}][Node ${a}]] [[id:${id(b)}][Node ${b}]]  :t:\n${drawer(id(i))}`
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

const moved = (a: Record<string, [number, number]>, b: Record<string, [number, number]>) =>
  Object.keys(a).filter(k => Math.hypot(present(a[k])[0] - present(b[k])[0], present(a[k])[1] - present(b[k])[1]) > 0.5).length

test('leaving the Graph while its layout settles stops it, and coming back goes on from there', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    // A settling run on cue: the first layout ends a second after the
    // build, and a flipped switch starts another (it re-arranges the graph).
    await expect.poll(async () => (await graphScene(page)).settling, { timeout: 15_000 }).toBe(false)
    await page.locator('.graph-control-row', { hasText: 'Show tags' }).click()
    expect((await graphScene(page)).settling).toBe(true)

    // Left mid-layout: nothing moves while the view hides.
    await gotoSection(page, 'Notebook')
    const left = await worldPositions(page)
    expect((await graphScene(page)).settling).toBe(false)
    await page.waitForTimeout(1500)
    expect(moved(left, await worldPositions(page))).toBe(0)

    // Back: the layout goes on from where it stood, and settles.
    await gotoSection(page, 'Graph')
    expect((await graphScene(page)).settling).toBe(true)
    await expect.poll(async () => (await graphScene(page)).settling, { timeout: 20_000 }).toBe(false)
    expect(moved(left, await worldPositions(page))).toBeGreaterThan(0)
  } finally {
    await ws.close()
  }
})

// A drag on a Settings colour strip changes the root's colours every frame.
// The kept Graph resolved its paints at each step, a style pass a paint, and
// held the drag to a few frames a second (2026-11-22). Hidden, it reads no
// style; shown again, it draws the colour the drag left. An untagged node
// lifts to the accent; the tagged ones wear their tag's colour.
const PLAIN = id(N + 1)
const WITH_PLAIN = `${ORG}*** Plain [[id:${id(1)}][Node 1]]\n${drawer(PLAIN)}`
test('a colour dragged in Settings while the Graph is hidden costs it nothing, and it shows the colour when it comes back', async () => {
  const ws = await launchWith(WITH_PLAIN)
  const { page } = ws
  const plainLift = async () => present((await graphScene(page)).nodes.find(node => node.id === PLAIN)).fillHi
  try {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    const before = await plainLift()

    await gotoSection(page, 'Notebook')
    // Every style the Graph reads from here on.
    await page.evaluate(() => {
      const w = window as unknown as { __graphReads: number }
      w.__graphReads = 0
      const read = window.getComputedStyle.bind(window)
      window.getComputedStyle = (el: Element, pseudo?: string | null) => {
        if (el.closest('.graph-view') !== null) w.__graphReads++
        return read(el, pseudo)
      }
    })

    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    const strip = page.getByRole('slider', { name: 'Accent hue' })
    await strip.scrollIntoViewIfNeeded()
    const box = present((await strip.boundingBox()))
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.2, y)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * (0.2 + 0.06 * i), y)
    await page.mouse.up()
    expect(await page.evaluate(() => (window as unknown as { __graphReads: number }).__graphReads)).toBe(0)

    const accent = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--color-accent)'
      document.body.appendChild(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    })
    await page.keyboard.press('Escape')
    await gotoSection(page, 'Graph')
    const after = await plainLift()
    expect(after).not.toBe(before)
    expect(after).toBe(accent)
  } finally {
    await ws.close()
  }
})

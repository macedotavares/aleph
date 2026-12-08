// The first layout in levels (EA14d, part 4; docs/plans/ea14-the-graph-at-a-million.md).
// Past 20,000 shown nodes with none placed, a summary of 2,000, the
// best-connected and the nodes that join them, lays out first, then the rest
// beside it; the badge names the layout and its progress past 300 ms; every
// node ends placed, linked nodes near each other, and saved: a relaunch lays
// nothing out.

import { expect, test, type Page } from '@playwright/test'
import { graphScene, waitForGraph } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-30 Wed 09:00]'
const id = (n: number) => `cf000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const drawer = (i: string) => `:PROPERTIES:\n:ID: ${i}\n:CREATED: ${STAMP}\n:END:\n`

// 21,000 blocks, each linking a hub one time in three and an earlier block,
// a tenth of them tagged (the tag hidden, as the Graph opens). Fixed by a seed.
const N = 21_000
let seed = 5
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
const rows: string[] = []
for (let i = 1; i <= N; i++) {
  const a = i <= 40 ? (i % 40) + 1 : rand() < 0.33 ? Math.floor(rand() * 40) + 1 : Math.floor(rand() * (i - 1)) + 1
  const tag = i % 10 === 0 ? '  :t:' : ''
  rows.push(`*** Node ${i} [[id:${id(a)}][Node ${a}]]${tag}\n${drawer(id(i))}`)
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows.join('')}`

/** The nodes drawn now, without reading their names. */
function drawn(page: Page): Promise<number> {
  return page.evaluate(() => {
    const view = document.querySelector('.graph-view') as (HTMLElement & { __graphNow?: () => { nodes: Array<{ hidden: boolean }> } }) | null
    if (!view?.__graphNow) return -1
    return view.__graphNow().nodes.filter(n => !n.hidden).length
  })
}

test('a large first layout shows its summary first, names its progress, and ends with every node placed and kept', async () => {
  test.setTimeout(300_000)
  const ws = await launchWith(ORG, { checkChanges: false })
  let { page } = ws
  try {
    await gotoSection(page, 'Graph')
    // The first level alone, before anything else is drawn.
    let first = -1
    for (let k = 0; k < 400 && first <= 0; k++) {
      first = await drawn(page)
      if (first <= 0) await page.waitForTimeout(25)
    }
    expect(first).toBe(2_000)

    // The badge names the layout and how far it has come.
    const badge = page.locator('.graph-stats')
    await expect(badge).toContainText(/Laying out \d+%/, { timeout: 10_000 })

    // It ends: every block drawn, the tag hidden by its switch.
    await expect.poll(async () => (await graphScene(page)).settling, { timeout: 240_000, intervals: [1_000] }).toBe(false)
    await expect(badge).not.toContainText('Laying out', { timeout: 2_000 })
    const scene = await graphScene(page)
    const blocks = scene.nodes.filter(n => n.kind === 'block')
    expect(blocks.length).toBe(N)
    expect(blocks.every(n => !n.hidden && Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true)

    // Linked nodes stand near each other: a link is far shorter than the
    // distance between two nodes at random.
    const at = new Map(scene.nodes.map(n => [n.id, n]))
    let linkSum = 0
    let links = 0
    for (const e of scene.edges) {
      if (e.hidden) continue
      const a = present(at.get(e.source))
      const b = present(at.get(e.target))
      linkSum += Math.hypot(a.x - b.x, a.y - b.y)
      links++
    }
    let pairSum = 0
    for (let k = 0; k < 5_000; k++) {
      const a = present(blocks[Math.floor(rand() * blocks.length)])
      const b = present(blocks[Math.floor(rand() * blocks.length)])
      pairSum += Math.hypot(a.x - b.x, a.y - b.y)
    }
    expect(linkSum / links).toBeLessThan(0.25 * (pairSum / 5_000))

    // Kept: a relaunch draws every node where it stood, to the unit places
    // are saved to (half a unit each way), and lays nothing out.
    const where = new Map(blocks.map(n => [n.id, [n.x, n.y] as const]))
    page = await ws.relaunch()
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    const again = await graphScene(page)
    expect(again.settling).toBe(false)
    let apart = 0
    for (const n of again.nodes) {
      const was = where.get(n.id)
      if (was && Math.hypot(n.x - was[0], n.y - was[1]) > Math.SQRT1_2 + 1e-6) apart++
    }
    expect(apart).toBe(0)
  } finally {
    await ws.close()
  }
})

test('a switch flipped during the levels lays out every node it shows, and the layout ends', async () => {
  test.setTimeout(300_000)
  const ws = await launchWith(ORG, { checkChanges: false })
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await expect.poll(() => drawn(page), { timeout: 30_000, intervals: [25] }).toBe(2_000)
    // Mid-level: the tags come back, and the levels' rest runs with them.
    await page.locator('.graph-control-row', { hasText: 'Show tags' }).click()
    await expect.poll(async () => (await graphScene(page)).settling, { timeout: 240_000, intervals: [1_000] }).toBe(false)
    await expect(page.locator('.graph-stats')).not.toContainText('Laying out', { timeout: 2_000 })
    const scene = await graphScene(page)
    expect(scene.nodes.length).toBe(N + 1)
    expect(scene.nodes.every(n => !n.hidden && Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true)
    // The tag stands among its blocks, not on the seed's disc.
    const tag = present(scene.nodes.find(n => n.kind === 'tag'))
    const tagged = scene.nodes.filter(n => n.kind === 'block' && n.tag === 't')
    const mean = tagged.reduce((a, n) => a + Math.hypot(n.x - tag.x, n.y - tag.y), 0) / tagged.length
    const blocks = scene.nodes.filter(n => n.kind === 'block')
    let spread = 0
    for (let k = 0; k < 2_000; k++) {
      const a = present(blocks[Math.floor(rand() * blocks.length)])
      const b = present(blocks[Math.floor(rand() * blocks.length)])
      spread += Math.hypot(a.x - b.x, a.y - b.y)
    }
    expect(mean).toBeLessThan(spread / 2_000)
  } finally {
    await ws.close()
  }
})

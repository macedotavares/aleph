// The Alt preview on the Graph (GraphNodePreview): Alt over a block's node
// shows the node and its first level as an outline; the pointer moved into
// the preview keeps it open after Alt is let go; Escape closes it; its
// bullet opens the node. Held before GraphView.tsx is split.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { graphNode, waitForGraph, waitForSettled } from './graph.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `ab000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const HUB = id(1)
const OTHER = id(2)

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Orchard plan
${drawer(HUB)}**** Plant pear trees
${drawer(id(3))}***** Order saplings
${drawer(id(4))}**** Mend the fence
${drawer(id(5))}*** Barn notes [[id:${HUB}][Orchard plan]]
${drawer(OTHER)}`

/** The middle of an element, in the viewport. */
async function centreOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox()
  if (box === null) throw new Error('the element has no box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const preview = (page: Page) => page.locator('.graph-preview')

/** The viewport point of a node's disc (the canvas fills the window, as graph-drag reads it). */
async function pointOf(page: Page, nodeId: string): Promise<{ x: number; y: number }> {
  const node = await graphNode(page, nodeId)
  return { x: node.sx, y: node.sy }
}

test('Alt over a node shows its first level, the pointer in the preview keeps it, Escape closes it, and its bullet opens the node', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Graph')
    await waitForGraph(page)
    await waitForSettled(page)

    // Without Alt a hover shows the tooltip and no preview.
    const at = await pointOf(page, HUB)
    await page.mouse.move(at.x - 40, at.y - 40)
    await page.mouse.move(at.x, at.y)
    await expect(page.locator('.graph-tooltip')).toBeVisible()
    await expect(preview(page)).toHaveCount(0)

    // Alt pressed while the pointer rests on the node opens the preview: the
    // node and its two children, the grandchild one click further.
    await page.keyboard.down('Alt')
    await expect(preview(page)).toBeVisible()
    await expect(preview(page)).toContainText('Orchard plan')
    await expect(preview(page)).toContainText('Plant pear trees')
    await expect(preview(page)).toContainText('Mend the fence')
    await expect(preview(page)).not.toContainText('Order saplings')
    await page.keyboard.up('Alt')

    // The pointer moves into the preview: it stays, Alt or no Alt.
    // The preview pops in on a short scale; read its box once that has run.
    await page.waitForTimeout(500)
    const inside = await centreOf(preview(page))
    // In small steps, through the gap between the node and the preview: a
    // jump from the node straight onto the preview closes it (found while
    // writing this spec, reported with it).
    await page.mouse.move(inside.x, inside.y, { steps: 40 })
    await page.waitForTimeout(800)
    await expect(preview(page)).toBeVisible()

    // Escape closes it.
    await page.keyboard.press('Escape')
    await expect(preview(page)).toHaveCount(0)

    // Opened again, a double click on its bullet goes to the node: the page's title is the node.
    const again = await pointOf(page, HUB)
    await page.mouse.move(again.x - 40, again.y - 40)
    await page.keyboard.down('Alt')
    await page.mouse.move(again.x, again.y)
    await expect(preview(page)).toBeVisible()
    await page.keyboard.up('Alt')
    const b = await centreOf(preview(page).locator('.outline-item-bullet').first())
    await page.mouse.move(b.x, b.y, { steps: 40 })
    await page.mouse.dblclick(b.x, b.y)
    await expect(preview(page)).toHaveCount(0)
    await expect(page.locator('.app-main:not(.app-main--side) .hoist-title')).toHaveText(['Orchard plan'])
  } finally {
    await ws.close()
  }
})

// "Show in graph" puts the node in the middle of the view, zoomed in until
// its label shows, and selects it as a click does, so its connections light
// up (TASKS.md, Graph, 2026-10-05). It framed the node with its neighbours,
// off centre, with a focus ring that went after four seconds. The layout may
// still be moving when the graph opens, so the camera follows the node until
// it settles.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `gs000000-0000-4000-a000-${String(n).padStart(12, '0')}`
let rows = ''
for (let n = 1; n <= 30; n++) {
  rows += `*** Node ${n} [[id:${id(((n * 7) % 30) + 1)}][Node ${((n * 7) % 30) + 1}]] and [[id:${id(((n * 11) % 30) + 1)}][x]]\n${drawer(id(n))}`
}
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}${rows}`

test('"Show in graph" centres the node, shows its label and selects it', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator('.block-editor-input', { hasText: /^Node 17 / }).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show in graph' }).click()
    const node = page.locator(`[data-graph-node="${id(17)}"]`)
    await expect(node).toHaveClass(/is-highlighted/)
    await expect(node.locator('.graph-node-label')).not.toHaveClass(/graph-node-label--off/)
    // In the middle of what the sidebar leaves: x to within a few pixels once
    // the layout settles, y between the title bar and the bottom.
    await expect
      .poll(async () =>
        node.locator('.graph-node-body').evaluate((body) => {
          const r = body.getBoundingClientRect()
          const sidebar = document.querySelector('.sidebar:not(.sidebar--hidden)')?.getBoundingClientRect().width ?? 0
          return Math.abs(r.left + r.width / 2 - (sidebar + innerWidth) / 2) < 4
        }),
      )
      .toBe(true)
    const y = await node.locator('.graph-node-body').evaluate((b) => {
      const r = b.getBoundingClientRect()
      return (r.top + r.height / 2) / innerHeight
    })
    expect(y).toBeGreaterThan(0.4)
    expect(y).toBeLessThan(0.65)
  } finally {
    await ws.close()
  }
})

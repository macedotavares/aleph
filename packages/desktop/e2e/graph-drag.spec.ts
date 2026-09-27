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

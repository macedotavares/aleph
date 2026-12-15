// A frosted surface over the sidebar frosts it (backlog #1616): the sidebar stands on the window's own
// material, so the glass lays the page's surface under what it reads (tokens.css, --overlay-blur).
// Read from pixels: with the window's content hidden, the sidebar's rows under it must not keep an edge.

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'
import { pixelsIn } from './ink.js'
import { drawer } from '../test-support/org-headings.js'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

for (const scheme of ['light', 'dark'] as const) {
  test(`the Settings window's glass blurs the sidebar's rows under it, ${scheme}`, async () => {
    const ws = await launchWith(ORG)
    const { page } = ws
    try {
      await page.emulateMedia({ colorScheme: scheme })
      await page.keyboard.press('ControlOrMeta+,')
      await expect(page.locator('.settings-pane')).toBeVisible()
      // The window's own content out of the way, its glass over the rows at the sidebar's left.
      await page.evaluate(() => {
        const pane = document.querySelector<HTMLElement>('.settings-pane')
        if (pane === null) throw new Error('no pane')
        pane.style.cssText = 'margin-inline: 0; left: 20px; top: 100px; animation: none'
        for (const child of Array.from(pane.children) as HTMLElement[]) child.style.visibility = 'hidden'
      })
      await page.waitForTimeout(600)
      const area = { x: 40, y: 150, width: 100, height: 90 }
      const sharpest = async () => {
        const px = await pixelsIn(page, area)
        let step = 0
        for (let y = area.y; y < area.y + area.height; y++) {
          for (let x = area.x; x < area.x + area.width - 1; x++) {
            const a = px.at(x, y)
            const b = px.at(x + 1, y)
            step = Math.max(step, Math.abs(a[0] + a[1] + a[2] - b[0] - b[1] - b[2]) / 3)
          }
        }
        return step
      }
      // Without the window the rows' text has edges of well over 60 levels; frosted, a step of a few levels at most remains.
      expect(await sharpest()).toBeLessThan(6)
    } finally {
      await ws.close()
    }
  })
}

// The settings window draws no resize grip at its bottom right corner
// (backlog 01a200d6, the word of 2026-11-22). `resize: both` on a box
// makes Chromium paint a grip there; the window still resizes by dragging
// the corner, with the grip's paint hidden. Read from pixels in both themes.

import { expect, test } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { inkIn } from './ink.js'
import { present } from '@aleph/shared'

for (const theme of ['light', 'dark']) {
  test(`settings window corner draws no grip and still resizes (${theme})`, async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.keyboard.press('ControlOrMeta+,')
      const pane = page.locator('.settings-pane')
      await expect(pane).toBeVisible()
      await pane.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      const box = present(await pane.boundingBox())
      // Read off a device-scale screenshot of the grip: its lines run 2 to 8px
      // in from the corner. The rounded edge (radius ~12px) crosses the 4 to
      // 9px square at most 6px in on the diagonal, so any ink reaching further
      // in than that is the grip.
      const clip = { x: box.x + box.width - 9, y: box.y + box.height - 9, width: 5, height: 5 }
      const ink = await inkIn(page, clip, 20)
      if (ink) {
        expect(ink.left).toBeGreaterThanOrEqual(box.x + box.width - 6.5)
        expect(ink.top).toBeGreaterThanOrEqual(box.y + box.height - 6.5)
      }

      // Dragging the corner still resizes the window.
      await page.mouse.move(box.x + box.width - 3, box.y + box.height - 3)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width - 3 + 40, box.y + box.height - 3 + 30, { steps: 5 })
      await page.mouse.up()
      const after = present(await pane.boundingBox())
      expect(after.width).toBeGreaterThan(box.width + 10)
    } finally {
      await ws.close()
    }
  })
}

// The side pane's left edge reads as the sidebar's (backlog #1571): under the
// pointer, a tint on the inner side only, 4 px of ink counting the hairline,
// the same at every height, with nothing left of the edge: the strip's outer
// half had drawn a heavier band over the hairline, and below the titlebar's
// glass only, a notch at the sticky trail. Read from the pixels in both themes.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'
import { inkIn, type Ink } from './ink.js'
import { drawer } from '../test-support/org-headings.js'

const PROJECT = 'w3000000-0000-4000-a000-000000000001'
let rows = ''
for (let i = 0; i < 60; i++) rows += `**** Row ${i}\n${drawer(`w3000000-0000-4000-a000-0000000001${String(i).padStart(2, '0')}`)}`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(PROJECT)}${rows}*** Notes
${drawer('w3000000-0000-4000-a000-000000000004')}`

/** Ink is anything off the ground by more than the faintest tint (the accent at 18%). */
const FAINT = 12

async function edgeInk(page: Page, x0: number, x1: number, y: number): Promise<Ink> {
  const ink = await inkIn(page, { x: x0, y, width: x1 - x0, height: 4 }, FAINT)
  if (ink === null) throw new Error(`nothing draws at the edge at y=${y}`)
  return ink
}

test('the side pane’s edge tints on its inner side only, as the sidebar’s does, at every height, in both themes', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page
      .locator('.app-main:not(.app-main--side) .block-editor-input', { hasText: /^Project$/ })
      .first()
      .click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await page.locator('.side-pane').waitFor()
    // Scrolled, so the titlebar's glass is drawn over the page's top.
    await page.evaluate(() => {
      const m = document.querySelector('.app-main:not(.app-main--side)')
      if (m !== null) m.scrollTop = 400
    })
    const pane = present(await page.locator('.side-pane').boundingBox())
    const sidebar = present(await page.locator('.sidebar').boundingBox())
    const sidebarRight = sidebar.x + sidebar.width
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(500)

      // The sidebar's own edge under the pointer: the reference.
      await page.mouse.move(sidebarRight - 2, 300)
      await page.waitForTimeout(150)
      const ref = await edgeInk(page, sidebarRight - 6, sidebarRight, 300)
      const refWidth = ref.right - ref.left
      expect(refWidth, `the sidebar's tint and hairline, ${theme}`).toBeGreaterThan(2)

      for (const y of [20, 300]) {
        await page.mouse.move(pane.x + 1, y)
        await page.waitForTimeout(150)
        const ink = await edgeInk(page, pane.x - 6, pane.x + 6, y === 20 ? 4 : 300)
        console.log(
          `the pane's edge at y=${y}, ${theme}: ink ${ink.left - pane.x} to ${ink.right - pane.x} px, ${(ink.right - ink.left).toFixed(2)} wide; the sidebar's ${refWidth.toFixed(2)}`,
        )
        expect(ink.left, `nothing left of the pane's edge at y=${y}, ${theme}`).toBeGreaterThanOrEqual(pane.x - 0.25)
        expect(Math.abs(ink.right - ink.left - refWidth), `the pane's ink width against the sidebar's at y=${y}, ${theme}`).toBeLessThanOrEqual(0.75)
      }
    }
  } finally {
    await ws.close()
  }
})

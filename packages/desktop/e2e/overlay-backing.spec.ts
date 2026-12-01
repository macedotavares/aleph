// A menu over the sidebar backs the strip it covers opaque while it is open
// (Miguel's answer of 2026-10-09): Chromium blurs nothing behind a popover
// where the window is see-through, and under the sidebar's veil it is, so
// the workspace picker showed the sidebar sharp (filed 2026-10-02).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row
${drawer('ob000000-0000-4000-a000-000000000001')}`

test('the workspace picker backs the sidebar strip it covers, and the backing goes with it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator('.sidebar-workspace-trigger').click()
    const menu = page.locator('.workspace-menu')
    await expect(menu).toBeVisible()
    // The pop-in scales the menu for a moment; measure it settled.
    await page.waitForTimeout(400)
    const backing = page.locator('.overlay-backing')
    await expect(backing).toHaveCount(1)
    const [m, b, s] = await Promise.all([
      menu.boundingBox(),
      backing.boundingBox(),
      page.locator('.sidebar').boundingBox(),
    ])
    // The menu's own box and shape, cut where the sidebar ends: the part
    // past the sidebar's right edge is clipped away.
    const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(2)
    near(b!.x, m!.x)
    near(b!.y, m!.y)
    near(b!.width, m!.width)
    near(b!.height, m!.height)
    const style = await backing.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, radius: getComputedStyle(el).borderRadius, shape: getComputedStyle(el).getPropertyValue('corner-shape'), clip: el.style.clipPath }))
    expect(style.bg).not.toBe('rgba(0, 0, 0, 0)')
    expect(style.radius).toBe(await menu.evaluate((el) => getComputedStyle(el).borderRadius))
    // Its corners are the menu's, shape and all (D137).
    expect(style.shape).toBe(await menu.evaluate((el) => getComputedStyle(el).getPropertyValue('corner-shape')))
    expect(style.shape).toBe('superellipse(2)')
    const overRight = Math.max(0, Math.round(m!.x + m!.width - (s!.x + s!.width)))
    expect(style.clip).toMatch(new RegExp(`^inset\\(0px ${overRight}(\\.\\d+)?px 0px 0px\\)$`))

    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(backing).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

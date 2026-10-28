// Today's marker stands centred on its date's line, on the page's title and
// on the Calendar's heading (design system D109), read from the pixels: its
// ink's middle against the day's number, which has no ascender or descender.
// The title's marker sat 3.65px low, centred on the title's box with the
// margin under it (your note of 2026-10-28).

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'
import { centreBelow, elementInk, textInk } from './ink.js'

const STAMP = '[2026-10-28 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`

test("today's marker stands centred on its date's line, on the page and on the Calendar's heading", async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    const day = String(new Date().getDate())
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      const marker = page.locator('.section-title-wrapper .today-marker')
      await expect(marker).toBeVisible()
      await page.waitForTimeout(300)
      const off = centreBelow(await elementInk(page, marker), await textInk(page, page.locator('.section-title'), day))
      expect(Math.abs(off), `the title's marker ${off.toFixed(2)}px below its date (${scheme})`).toBeLessThanOrEqual(0.75)
    }

    // The continuous Calendar: today's heading, with a row so the day is made.
    await page.locator('.outline-item-add-row').first().click()
    await page.keyboard.type('a row on today')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Calendar' }).click()
    await page.getByRole('switch', { name: 'Continuous scrolling' }).click()
    await page.keyboard.press('Escape')
    const marker = page.locator('.day-stream .today-marker')
    await expect(marker).toBeVisible()
    await page.waitForTimeout(600)
    const label = page.locator('.day-heading-line .day-heading-label')
    const off = centreBelow(await elementInk(page, marker), await textInk(page, label, day))
    expect(Math.abs(off), `the heading's marker ${off.toFixed(2)}px below its date`).toBeLessThanOrEqual(0.75)
  } finally {
    await ws.close()
  }
})

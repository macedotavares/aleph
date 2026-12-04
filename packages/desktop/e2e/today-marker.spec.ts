// Today's marker stands centred on its date's line, on the page's title and
// on the Calendar's heading (design system D109), read from the pixels: its
// ink's middle against the day's number, which has no ascender or descender.
// The title's marker sat 3.65px low, centred on the title's box with the
// margin under it (the note of 2026-10-28). Since 2026-11-14 it sits a
// quarter of the face's cap height less its x-height below the digits'
// middle, where the line reads as centred (the Inbox: 1px down); the
// Calendar's heading keeps the digits' middle.


import { expect, test, type Page } from '@playwright/test'
import { launchWith } from './workspace.js'
import { centreBelow, elementInk, textInk } from './ink.js'
import { awayFromMidnight } from '../test-support/away-from-midnight.js'

// A run that crosses midnight between the runner's clock and the app's would
// name two days: the spec waits out the minutes around midnight first
// (test-support/away-from-midnight.ts, docs/test-audit.md, EC7).
await awayFromMidnight()

/**
 * How far below its digits' middle `el`'s line reads as centred, from its
 * face's heights. They are read from the cut the line draws: a face with an
 * optical-size axis picks its cut by the size it is set at, and the title
 * pins its own (D141, Source Serif at opsz 18), so the canvas is set at that
 * size. At 100px it read the display cut, a drop of 0.052em where the title
 * draws 0.045em.
 */
function opticalDrop(page: Page, el: ReturnType<Page['locator']>): Promise<number> {
  return el.evaluate((node) => {
    const style = getComputedStyle(node)
    const pinned = /"opsz" ([\d.]+)/.exec(style.fontVariationSettings)
    const opsz = pinned?.[1]
    const size = opsz === undefined ? parseFloat(style.fontSize) : parseFloat(opsz)
    const c = document.createElement('canvas').getContext('2d')!
    c.font = `${style.fontWeight} ${size}px ${style.fontFamily}`
    const cap = c.measureText('H').actualBoundingBoxAscent / size
    const x = c.measureText('x').actualBoundingBoxAscent / size
    return ((cap - x) / 4) * parseFloat(style.fontSize)
  })
}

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
      const drop = await opticalDrop(page, page.locator('.section-title'))
      expect(drop).toBeGreaterThan(0.8)
      const off = centreBelow(await elementInk(page, marker), await textInk(page, page.locator('.section-title'), day))
      expect(Math.abs(off - drop), `the title's marker ${off.toFixed(2)}px below its date, ${drop.toFixed(2)} wanted (${scheme})`).toBeLessThanOrEqual(0.75)
    }

    // The continuous Calendar: today's heading, with a row so the day is made.
    await page.locator('.outline-item-add-row').first().click()
    await page.keyboard.type('a row on today')
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+,')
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

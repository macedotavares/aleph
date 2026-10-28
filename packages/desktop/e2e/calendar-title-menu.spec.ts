// A calendar year's, month's and day's title has the row's right-click
// menu (Miguel's answer of 2026-10-08: a day is a block), with what its row
// in the calendar offers and no more: pin, History, Show in graph; no move,
// no kind, no delete. The Calendar's own title, an anchor's, has none.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row
${drawer('ct000000-0000-4000-a000-000000000001')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`

const labels = (page: Page) => page.locator('.block-context-menu-item').allTextContents()

test('the day\'s title and the month\'s take the row\'s menu, with the entries a day can take', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // Calendar opens on today's page.
    await gotoSection(page, 'Calendar')
    const title = page.locator('.section-title')
    const marker = page.locator('.section-title-wrapper .today-marker')
    await expect(marker).toBeVisible()
    await title.click({ button: 'right' })
    const menu = page.locator('.block-context-menu')
    await expect(menu).toBeVisible()
    const day = await labels(page)
    expect(day).toEqual(expect.arrayContaining(['Pin to sidebar', 'History', 'View…']))
    // No link reaches today, so the graph has no node for it (2026-10-16).
    for (const gone of ['Move to…', 'Turn into search node', 'Turn into code block', 'Add tag', 'Duplicate', 'Show in graph']) {
      expect(day, JSON.stringify(day)).not.toContain(gone)
    }
    await expect(page.locator('.block-context-menu-item', { hasText: 'Delete block' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)

    // Up to the month: its title has the menu too.
    await page.locator('.breadcrumb-bar .crumb').nth(-1).click()
    await expect(marker).toHaveCount(0)
    await title.click({ button: 'right' })
    await expect(menu).toBeVisible()
    const month = await labels(page)
    expect(month).toEqual(expect.arrayContaining(['Pin to sidebar', 'History']))
    // A month is no node of the graph.
    expect(month).not.toContain('Move to…')
    expect(month).not.toContain('Show in graph')
    await page.keyboard.press('Escape')

    // The Calendar's own title has none.
    await page.locator('.breadcrumb-bar .crumb').first().click()
    await expect(title).toHaveText('Calendar')
    await title.click({ button: 'right' })
    await page.waitForTimeout(300)
    await expect(menu).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

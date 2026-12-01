// Back and Forward give a view back its scroll position, as a browser does
// (`useHistoryScroll`). Filed 2026-10-05.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const LONG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${Array.from({ length: 80 }, (_, i) => `*** Row ${i + 1}\n${i === 59 ? '**** Under row 60\n' : ''}`).join('')}`

const scrollTop = (page: Page) => page.locator('.app-main').evaluate(el => el.scrollTop)
const row = (page: Page, text: string) =>
  page.locator('.outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) }) }).first()

test('Back returns to where the outline was scrolled, and Forward to where the next page was', async () => {
  const ws = await launchWith(LONG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(row(page, 'Row 80')).toBeAttached()
    await page.locator('.app-main').evaluate(el => { el.scrollTop = 1200 })
    await page.waitForTimeout(300)
    const before = await scrollTop(page)
    expect(before).toBeGreaterThan(1000)

    await row(page, 'Row 60').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Row 60')
    await page.waitForTimeout(500)
    const hoisted = await scrollTop(page)

    await page.keyboard.press('ControlOrMeta+[')
    await expect(row(page, 'Row 80')).toBeAttached()
    await expect.poll(() => scrollTop(page)).toBe(before)

    await page.keyboard.press('ControlOrMeta+]')
    await expect(page.locator('.hoist-title')).toHaveText('Row 60')
    await expect.poll(() => scrollTop(page)).toBe(hoisted)

    await page.keyboard.press('ControlOrMeta+[')
    await expect.poll(() => scrollTop(page)).toBe(before)
  } finally {
    await ws.close()
  }
})

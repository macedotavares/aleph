// Settings › Calendar, as the Calendar specs reach it: the tag chosen for
// every day (backlog #1586 and #1587).

import { expect, type Page } from '@playwright/test'

/** Settings › Calendar: `tag` chosen for every day. */
export async function chooseDayTag(page: Page, tag: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+,')
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Calendar' }).click()
  const row = page.locator('.settings-item', { has: page.locator('.settings-item-label', { hasText: 'Tag for every day' }) })
  await row.locator('.settings-default-tag').click()
  await expect(page.locator('.picker-search')).toBeFocused()
  await page.keyboard.type(tag)
  await page.locator('.picker-item', { hasText: new RegExp(`^#?${tag}$`) }).click()
  await expect(row.locator('.settings-default-tag .block-tag')).toHaveText(new RegExp(tag))
  await page.keyboard.press('Escape')
  await expect(page.locator('.settings-pane')).toHaveCount(0)
}

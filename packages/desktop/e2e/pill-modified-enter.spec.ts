// Shift+Enter and Cmd+Enter on a resting clone pill do what they do on a
// row: a first child, and the checkbox (TASKS.md, filed 2026-09-29). They
// fell to the plain Enter and made a sibling.

import { expect, test } from '@playwright/test'
import { CLONE_ROW, gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

// The first António pill on Home, at rest and selected.
async function selectPill(page: Page) {
  await gotoSection(page, 'Home')
  const pill = page.locator('.pill-widget').first()
  await expect(pill).toBeVisible()
  await pill.locator('.clone-pill').click()
  await expect(pill).toBeFocused()
  return pill
}

const rowsOnHome = (page: Page) => page.locator('.outline-item-row[data-row-key]').count()

test('Shift+Enter on a pill makes its first child, and no sibling', async () => {
  const ws = await launchWith(CLONE_ROW)
  try {
    const { page } = ws
    const pill = await selectPill(page)
    // The row keeps its key as the place becomes a wrapper (the clone rule:
    // a child typed under a clone stays local), so find it by the key.
    const key = await page.locator('.outline-item-row[data-row-key]').filter({ has: pill }).first().getAttribute('data-row-key')
    const item = page.locator('.outline-item').filter({ has: page.locator(`.outline-item-row[data-row-key="${key}"]`) }).first()
    const before = await rowsOnHome(page)
    await page.keyboard.press('Shift+Enter')
    // One new row, inside the pill's item, holding the caret.
    await expect.poll(() => rowsOnHome(page)).toBe(before + 1)
    await expect(item.locator('.outline-item-children .block-editor-input:focus')).toHaveCount(1)
    await expect(item.locator('.outline-item-children .block-editor-input:focus')).toHaveText('')
  } finally {
    await ws.close()
  }
})

test('Cmd+Enter on a pill gives the row its checkbox, and no new row', async () => {
  const ws = await launchWith(CLONE_ROW)
  try {
    const { page } = ws
    const pill = await selectPill(page)
    const row = page.locator('.outline-item-row').filter({ has: pill }).first()
    const before = await rowsOnHome(page)
    await expect(row.locator('.task-checkbox')).toHaveCount(0)
    await page.keyboard.press('Meta+Enter')
    await expect(row.locator('.task-checkbox')).toHaveCount(1)
    await page.waitForTimeout(300)
    expect(await rowsOnHome(page)).toBe(before)
  } finally {
    await ws.close()
  }
})

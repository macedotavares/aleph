// A value that is no node of its own has nowhere in the org file for
// children: Shift+Enter under it used to make rows that showed and were gone
// at the next launch. Until values can keep children, it refuses with the
// visual bell and makes nothing.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, openFieldFromTray, VALUE_EDITING } from './workspace.js'
import type { Page } from 'playwright'

async function openDraft(page: Page) {
  await gotoSection(page, 'Library')
  await page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: /^Draft$/ }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await page.waitForTimeout(800)
  // `status` is empty and optional, so it waits in the tray until opened.
  await openFieldFromTray(page, 'Status')
}

function field(page: Page, key: string) {
  return page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: new RegExp(`^${key}$`) }) })
    .first()
}

test('Shift+Enter under a text value rings the bell and makes no child', async () => {
  const ws = await launchWith(VALUE_EDITING)
  try {
    const { page } = ws
    await openDraft(page)
    await field(page, 'status').locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(500)
    await page.keyboard.type('shipped')
    await page.waitForTimeout(400)

    await page.keyboard.press('Shift+Enter')
    const valueRow = field(page, 'status')
      .locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^shipped$/ }) })
      .first()
    await expect(valueRow).toHaveAttribute('data-bell', '')

    // Expanded, the value shows no child row.
    await field(page, 'status').locator('.property-field-values .outline-item-bullet').first().click()
    await page.waitForTimeout(700)
    await expect(field(page, 'status').locator('.block-editor-input')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

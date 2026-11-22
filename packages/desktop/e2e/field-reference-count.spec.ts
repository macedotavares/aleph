// A field's name carries no reference count where it is a column heading:
// in a block's properties table and in a tag's Fields (TASKS.md, filed
// 2026-09-30). Its row under Properties, where the definition is a node of
// its own, keeps the count.
//
// `status` is bound in `task`'s Fields, so it has two places and its count
// reads 1 wherever it shows.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'

const statusRow = (page: Page, scope: string) =>
  page
    .locator(`${scope} .outline-item-row`)
    .filter({ has: page.locator('.block-editor-input, .clone-pill', { hasText: /^status$/ }) })
    .first()

async function expand(page: Page, text: string) {
  await page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input, .clone-pill', { hasText: new RegExp(`^${text}$`) }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await page.waitForTimeout(400)
}

test('the count goes from a field name in the properties table and in Fields, and stays under Properties', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws

    await gotoSection(page, 'Properties')
    const underProperties = statusRow(page, '')
    await expect(underProperties).toBeVisible()
    await expect(underProperties.locator('.block-reference-count')).toHaveText('1')
    await expect(underProperties.locator('.block-reference-count')).toHaveAttribute('title', 'Appears in 1 other place')

    await gotoSection(page, 'Library')
    await expand(page, 'Write the thing')
    const keyCell = statusRow(page, '.property-table-key')
    await expect(keyCell).toBeVisible()
    await expect(keyCell.locator('.block-reference-count')).toHaveCount(0)

    await gotoSection(page, 'Tags')
    const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
    if (await crumb.count() > 0) {
      await crumb.click()
      await page.waitForTimeout(500)
    }
    await expand(page, 'task')
    await expand(page, 'Fields')
    const binding = statusRow(page, '.outline-item-children')
    await expect(binding).toBeVisible()
    await expect(binding.locator('.block-reference-count')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

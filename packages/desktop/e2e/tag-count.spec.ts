// A tag's row in the Schema's Tags outline shows how many blocks carry it,
// in the reference count's place, and the count opens its References onto
// "Tagged with this" (TASKS.md, filed 2026-09-30).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

test('the tag row counts its carriers, and the count opens them', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Tags')
    const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
    if (await crumb.count() > 0) {
      await crumb.click()
      await page.waitForTimeout(500)
    }
    const tagRow = page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^task$/ }) })
      .first()
    const count = tagRow.locator('.block-reference-count')
    await expect(count).toHaveText('1')
    await count.click()
    await expect(page.locator('.references-subsection', { hasText: 'Tagged with this' })).toBeVisible()
    await expect(page.locator('.references-subsection', { hasText: 'Tagged with this' })).toContainText('Write the thing')
  } finally {
    await ws.close()
  }
})

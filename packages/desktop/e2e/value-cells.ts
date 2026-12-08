// A value cell, as the specs of the value fixtures reach it (`VALUE_EDITING`
// and `VALUE_PILLS` in workspace.ts): `Draft`'s properties pane, and a
// property's field in its table.

import type { Locator, Page } from '@playwright/test'
import { gotoSection } from './workspace.js'

/** Opens `Draft`'s properties pane: the Library, then a click on its row's bullet. */
export async function openDraftPane(page: Page): Promise<void> {
  await gotoSection(page, 'Library')
  await page.waitForTimeout(500)
  await page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: /^Draft$/ }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await page.waitForTimeout(600)
}

/** The property table's row whose key reads `key`. */
export function fieldOf(page: Page, key: string): Locator {
  return page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: new RegExp(`^${key}$`) }) })
    .first()
}

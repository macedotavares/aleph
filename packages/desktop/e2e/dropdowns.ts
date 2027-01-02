// A dropdown that opens the shared picker (`PickerSelect`), as the specs pick
// in it: by the words a person reads.

import { expect, type Locator, type Page } from '@playwright/test'
import { exactly } from './rows.js'

/** The open picker. */
export const picker = (page: Page): Locator => page.locator('.picker-popover:not(.is-loading)')

/** Opens `dropdown` and picks the choice that reads `label`; the picker has closed. */
export async function choose(dropdown: Locator, label: string): Promise<void> {
  const page = dropdown.page()
  await dropdown.click()
  await picker(page)
    .locator('.picker-item', { hasText: exactly(label) })
    .click()
  await expect(picker(page)).toHaveCount(0)
}

/** What `dropdown` offers, in order; it is closed again after. */
export async function choicesOf(dropdown: Locator): Promise<string[]> {
  const page = dropdown.page()
  await dropdown.click()
  await expect(picker(page).locator('.picker-item').first()).toBeVisible()
  const texts = await picker(page).locator('.picker-item').allTextContents()
  await page.keyboard.press('Escape')
  await expect(picker(page)).toHaveCount(0)
  return texts
}

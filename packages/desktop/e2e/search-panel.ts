// A search node, as the search specs reach it: opened by its row's toggle,
// which shows its setup panel, the clauses added from the panel's buttons,
// and the rows it lists read by title.

import { expect, type Locator, type Page } from '@playwright/test'
import { exactly } from './rows.js'
import { gotoSection } from './workspace.js'

/** Opens the search node titled `title` in `section`, by its row's toggle, and waits for its setup panel. */
export async function openSearchNode(page: Page, section: string, title: string): Promise<void> {
  await gotoSection(page, section)
  const row = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: exactly(title) }) }).first()
  await row.locator('.outline-item-toggle').first().click()
  await expect(page.locator('.search-setup-panel')).toBeVisible()
}

/**
 * The titles of the rows the search node titled `title` lists, sorted, read a
 * second after the call. The same blocks can sit beside it, so only rows
 * inside its item count, and its setup panel's own rows (a Node clause's
 * picked node) are none of them.
 */
export async function searchResults(page: Page, title: string): Promise<string[]> {
  await page.waitForTimeout(1000)
  return page.evaluate((title) => {
    const own = [...document.querySelectorAll('.block-editor-input')].find((el) => el.textContent.trim() === title)
    const item = own?.closest('.outline-item')
    const out = new Set<string>()
    for (const el of item?.querySelectorAll('.block-editor-input') ?? []) {
      if (el === own || el.closest('.search-setup-panel')) continue
      const t = el.textContent.trim()
      if (t) out.add(t)
    }
    return [...out].sort()
  }, title)
}

/** The setup panel's button that adds a clause, by its label (`+ Node`, `+ Text`…). */
export const addClauseButton = (page: Page, label: string): Locator => page.locator('.search-setup-actions button', { hasText: label })

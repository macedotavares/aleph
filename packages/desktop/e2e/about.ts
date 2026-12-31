// Settings › About's facts, read from a spec that stands on another page
// (backlog #2299: every fact Settings shows is there).

import { expect, type Page } from '@playwright/test'

/**
 * With Settings open, About says how close Aleph's reading of where you are is;
 * then back to the page `then`.
 */
export async function aboutSaysWhereYouAre(page: Page, then: string): Promise<void> {
  const rail = page.locator('.settings-pane-nav .sidebar-item')
  await rail.filter({ hasText: 'About' }).click()
  await expect(page.locator('.settings-item', { hasText: 'Where you are' })).toContainText(/Aleph knows where you are, to within about \d+ metres/)
  await rail.filter({ hasText: then }).click()
  await expect(page.locator('.settings-pane-title')).toHaveText(then)
}

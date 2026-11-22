// A `#` typed inside a word opens the tag menu too (your answer,
// 2026-10-08): `C#` opens it until the space closes it; a `#` before a
// digit (`issue#42`), in a URL or in a path stays text. With nothing typed
// after the `#` (your answer, 2026-11-22): at a word start the menu
// highlights its first tag and Enter takes it; inside a word ("C#") it
// highlights none until ↓, so Enter is the row's Enter.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const items = (page: import('playwright').Page) => page.locator('.mention-autocomplete-item')

test('a # inside a word opens the tag menu, and Enter on an empty query is the row\'s', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator('.outline-item-add-row').first().click()
    const editor = page.locator('.outline-item-row .block-editor-input:focus')
    await expect(editor).toHaveCount(1)

    // "C#": the menu opens on the empty query, with no tag highlighted.
    await page.keyboard.type('C#')
    await expect(items(page).first()).toBeVisible()
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(0)
    // Enter tags nothing: it is the row's Enter. "C#" stays, a new row takes the caret.
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    const first = page.locator('.outline-item-row', { hasText: 'C#' }).first()
    await expect(first.locator('.block-editor-input')).toHaveText('C#')
    await expect(first.locator('.block-tag')).toHaveCount(0)
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveText('')
    await expect(items(page)).toHaveCount(0)

    // A # before a digit, in a URL and in a path: text, no menu.
    for (const text of ['issue#4', ' https://x.com/a#b', ' docs/plans/x.md#anchor']) {
      await page.keyboard.type(text)
      await page.waitForTimeout(200)
      await expect(items(page)).toHaveCount(0)
      await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
    }

    // "C#ta": the menu opens inside the word; the space closes it.
    await page.keyboard.type(' C#ta')
    await expect(items(page).filter({ hasText: /^task$/ })).toHaveCount(1)
    await page.keyboard.type(' ')
    await page.waitForTimeout(200)
    await expect(items(page)).toHaveCount(0)

    // Opened again inside a word, Enter on a match tags the row.
    await page.keyboard.type('C#ta')
    await expect(items(page).filter({ hasText: /^task$/ })).toHaveCount(1)
    await page.keyboard.press('Enter')
    const row = page.locator('.outline-item-row', { hasText: 'issue#4' }).first()
    await expect(row.locator('.block-tag', { hasText: 'task' })).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('with nothing typed after the #, Enter takes the highlighted tag at a word start, and inside a word after ↓', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await page.locator('.outline-item-add-row').first().click()
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveCount(1)

    // At a word start: the first tag is highlighted, and Enter tags the row with it; the # goes.
    await page.keyboard.type('Tagging a row #')
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(1)
    const picked = (await page.locator('.mention-autocomplete-item--selected').innerText()).trim()
    await page.keyboard.press('Enter')
    const first = page.locator('.outline-item-row', { hasText: 'Tagging a row' }).first()
    await expect(first.locator('.block-tag', { hasText: picked })).toHaveCount(1)
    await expect(first.locator('.block-editor-input')).not.toContainText('#')
    await expect(items(page)).toHaveCount(0)

    // Inside a word: ↓ highlights the first tag, and Enter then takes it.
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveText('')
    await page.keyboard.type('Another row#')
    await expect(items(page).first()).toBeVisible()
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(0)
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(1)
    await page.keyboard.press('Enter')
    const second = page.locator('.outline-item-row', { hasText: 'Another row' }).first()
    await expect(second.locator('.block-tag')).toHaveCount(1)
    await expect(second.locator('.block-editor-input')).not.toContainText('#')
  } finally {
    await ws.close()
  }
})

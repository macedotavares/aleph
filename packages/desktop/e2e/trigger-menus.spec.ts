// The `#` and `@` menus open where a word starts, and close with the row.
//
// Filed 2026-09-29 (no word boundary, never close on their own) and hit
// 2026-09-30: a pasted `https://oklch.com/#0.4559,…` link opened the tag
// menu's "+ Create" and nothing closed it, since Escape reaches the editor
// alone and the click outside had already blurred the row.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const URL = 'https://oklch.com/#0.4559,0.1949,271.06,100'

test('a pasted URL with a fragment opens no menu, a typed # at a word start does, and leaving the row closes it', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-add-row').first().click()
    const editor = page.locator('.outline-item-row .block-editor-input:focus')
    await expect(editor).toHaveCount(1)

    // A real paste, through the clipboard, so the input event is a paste.
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), URL)
    await page.keyboard.press('ControlOrMeta+v')
    await page.waitForTimeout(300)
    await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
    await expect(page.locator('.mention-autocomplete-item')).toHaveCount(0)

    // An email address is text; a # after a space opens the menu.
    await page.keyboard.type(' ana@example.org')
    await page.waitForTimeout(200)
    await expect(page.locator('.mention-autocomplete-item')).toHaveCount(0)
    await page.keyboard.type(' #ta')
    await expect(page.locator('.mention-autocomplete-item', { hasText: /^task$/ })).toHaveCount(1)

    // A space ends the name, and the menu.
    await page.keyboard.type(' ')
    await page.waitForTimeout(200)
    await expect(page.locator('.mention-autocomplete-item')).toHaveCount(0)

    // Open it again, then leave the row by clicking the page title.
    await page.keyboard.type('#ta')
    await expect(page.locator('.mention-autocomplete-item', { hasText: /^task$/ })).toHaveCount(1)
    await page.locator('.hoist-title, .section-title').first().click()
    await page.waitForTimeout(200)
    await expect(page.locator('.mention-autocomplete-item')).toHaveCount(0)
    await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// Hit 2026-10-08: a pause after "@Lúcia Calheiros" saved the row, the next key
// searched again, and the row matched its own query, first and highlighted.
// Enter linked the row to itself, and the link's label followed the row's
// text: each save took in what was typed after it, for ever.
test('the row typed in is no result of its own @ menu, and the text after a mention stays as typed', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-add-row').first().click()
    const editor = page.locator('.outline-item-row .block-editor-input:focus')
    await expect(editor).toHaveCount(1)
    const rowId = await editor.getAttribute('data-block-id')

    await page.keyboard.type('@Lúcia Calheiros')
    // The row saves in the pause; the space searches again.
    await page.waitForTimeout(1000)
    await page.keyboard.type(' ')
    await page.waitForTimeout(600)
    await expect(page.locator('.mention-autocomplete-item')).toHaveCount(0)
    await expect(page.locator('.mention-autocomplete-create.mention-autocomplete-item--selected')).toHaveCount(1)

    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    const pill = editor.locator('.inline-link')
    await expect(pill).toHaveCount(1)
    expect(await pill.getAttribute('data-link-id')).not.toBe(rowId)
    await page.keyboard.type('vai ficar')
    await page.waitForTimeout(1000)
    await expect(editor).toHaveText(/^Lúcia Calheiros ?vai ficar\u200b?$/)
  } finally {
    await ws.close()
  }
})

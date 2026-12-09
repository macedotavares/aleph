// Typing right after a click on the + row lands in the row the click makes
// (2026-10-18). The row reaches the caret a few frames after the click, and
// a key typed in between, with the page holding focus, started a row of its
// own at the page's end (the focus keeper's), splitting what was typed in
// two: "t" in one row, "ext …" in the other.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-18 Sun 09:00]'
const { drawer } = madeAt(STAMP)
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** the first row
${drawer('ar000000-0000-4000-a000-000000000001')}`

test('keys typed at once after a click on the + row all land in the row it makes', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const rows = page.locator('.outliner .block-editor-input')
    await expect(rows).toHaveText(['the first row'])
    // The second press while the caret is still in the first new row.
    for (const word of ['abc', 'def']) {
      await page.locator('.outline-item-add-row').last().click()
      await page.keyboard.type(word)
    }
    await expect(rows).toHaveText(['the first row', 'abc', 'def'])
  } finally {
    await ws.close()
  }
})

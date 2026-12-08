// A tag's name for reading is the tag icon, then the name (design-system
// D119; the Inbox of 2026-11-13: # is only the key that starts a tag, and
// the tag icon stands for a tag everywhere else). The icon sits on the
// name's line: its ink's centre within 0.75 px of the centre of the name's
// letters, a name with no ascender or descender, in both themes.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { elementInk, textInk } from './ink.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-11-13 Fri 09:00]'
const { drawer } = madeAt(STAMP)
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row  :mono:
${drawer('tn000000-0000-4000-a000-000000000001')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** mono
${drawer('tn000000-0000-4000-a000-000000000002')}`

test('the # menu lists each tag by its icon and name, the icon on the name’s line', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-add-row').first().click()
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveCount(1)
    await page.keyboard.type('#mo')
    const item = page.locator('.mention-autocomplete-item').filter({ hasText: /^mono$/ })
    await expect(item).toHaveCount(1)
    // No # before the name: the icon stands for the tag.
    await expect(item.locator('.tag-name-icon')).toHaveCount(1)
    await expect(item).not.toContainText('#')
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(150)
      const icon = await elementInk(page, item.locator('.tag-name-icon'))
      const name = await textInk(page, item, 'mono')
      const off = (icon.top + icon.bottom) / 2 - (name.top + name.bottom) / 2
      console.log(`[ink] ${theme} icon ${icon.top}-${icon.bottom} name ${name.top}-${name.bottom} off ${off}`)
      expect(Math.abs(off), theme).toBeLessThanOrEqual(0.75)
    }
  } finally {
    await ws.close()
  }
})

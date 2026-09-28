// The visual bell: a gesture that does nothing on purpose shakes its row
// (`lib/row-bell.ts`), and changes nothing else.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// Alice is tagged, so the Library files her at its top level.
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** First
*** Second
*** Alice  :person:
${drawer('rb000000-0000-4000-a000-000000000001')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

function row(page: Page, title: string) {
  return page
    .locator('.outline-item-row[data-row-key]', {
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }),
    })
    .first()
}

/** Put the caret at the end of the focused editor's text. */
async function caretToEnd(page: Page) {
  await page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(range)
  })
}

test.describe('the visual bell', () => {
  test('Tab on a first row shakes it and moves nothing', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Home')
      await row(page, 'First').locator('.block-editor-input').click()

      await page.keyboard.press('Tab')
      await expect(row(page, 'First')).toHaveAttribute('data-bell', '')
      // The shake ends and the row can ring again.
      await expect(row(page, 'First')).not.toHaveAttribute('data-bell', '')
      await expect(page.locator('.outline-item-children .block-editor-input', { hasText: /^First$/ })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('Enter on a top-level Library row shakes it and adds no row', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Library')
      await row(page, 'Alice').locator('.block-editor-input').click()
      await caretToEnd(page)
      const before = await page.locator('.outline-item-row[data-row-key]').count()

      await page.keyboard.press('Enter')
      await expect(row(page, 'Alice')).toHaveAttribute('data-bell', '')
      await page.waitForTimeout(400)
      expect(await page.locator('.outline-item-row[data-row-key]').count()).toBe(before)
    } finally {
      await ws.close()
    }
  })
})

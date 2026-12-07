// Enter in the `#` menu acts on what was typed, however fast.
//
// Found 2026-09-28 by the undo suite: `#trip` typed at full speed, then Enter
// at once, tagged the row `#pessoa`. The search behind the menu waits 150ms
// after a key, so Enter found the matches for the bare `#`, and the first of
// them was highlighted. With a pause before Enter it tagged `#trip`.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, UNDO_HOME } from './workspace.js'
import type { Page } from 'playwright'

const row = (page: Page, text: string) => page
  .locator('.outline-item-row')
  .filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^${text}`) }) })
  .first()

/** `#`, then its matches arrive, then the rest of the name at full speed. */
async function typeTag(page: Page, name: string) {
  await page.keyboard.type(' #')
  await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('pessoa')
  await page.keyboard.type(name)
}

async function typeAtEnd(page: Page, text: string) {
  await row(page, text).locator('.block-editor-input').first().click()
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

test.describe('Enter in the # menu, typed at full speed', () => {
  test('a new name is created, not the first match for the bare #', async () => {
    const ws = await launchWith(UNDO_HOME)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await typeAtEnd(page, 'Plans for May')
      await typeTag(page, 'trip')
      await page.keyboard.press('Enter')
      await expect(row(page, 'Plans for May').locator('.block-tag-name')).toHaveText(['trip'])
    } finally {
      await ws.close()
    }
  })

  test('a name that matches takes the match, as it would after a pause', async () => {
    const ws = await launchWith(UNDO_HOME)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await typeAtEnd(page, 'Plans for May')
      await typeTag(page, 'pes')
      await page.keyboard.press('Enter')
      await expect(row(page, 'Plans for May').locator('.block-tag-name')).toHaveText(['pessoa'])
    } finally {
      await ws.close()
    }
  })

  test('keys typed right after Enter stay text', async () => {
    const ws = await launchWith(UNDO_HOME)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await typeAtEnd(page, 'Plans for May')
      await typeTag(page, 'trip')
      await page.keyboard.press('Enter')
      await page.keyboard.type('ok')
      const plans = row(page, 'Plans for May')
      await expect(plans.locator('.block-tag-name')).toHaveText(['trip'])
      await expect(plans.locator('.block-editor-input').first()).toHaveText(/^Plans for May ?ok$/)
    } finally {
      await ws.close()
    }
  })

  test("the hoisted title's # menu does the same", async () => {
    const ws = await launchWith(UNDO_HOME)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await row(page, 'Plans for May').locator('.outline-item-bullet').first().dblclick()
      await expect(page.locator('.hoist-title')).toHaveText(['Plans for May'])
      await page.locator('.hoist-title').click()
      await page.evaluate(() => {
        const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
        const el = document.activeElement as HTMLElement
        const range = document.createRange()
        range.selectNodeContents(el)
        range.collapse(false)
        const sel = inPage(window.getSelection())
        sel.removeAllRanges()
        sel.addRange(range)
      })
      await typeTag(page, 'trip')
      await page.keyboard.press('Enter')
      await expect(page.locator('.hoist-title-tags .block-tag-name')).toHaveText(['trip'])
    } finally {
      await ws.close()
    }
  })

  test('the Add tag field does the same', async () => {
    const ws = await launchWith(UNDO_HOME)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await row(page, 'Plans for May').locator('.block-editor-input').first().click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Add tag' }).click()
      const input = page.locator('.block-tag-input')
      await expect(input).toBeFocused()
      await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('pessoa')
      await page.keyboard.type('trip')
      await page.keyboard.press('Enter')
      await expect(row(page, 'Plans for May').locator('.block-tag-name')).toHaveText(['trip'])
    } finally {
      await ws.close()
    }
  })
})

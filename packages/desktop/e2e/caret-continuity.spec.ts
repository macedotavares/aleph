// Where the caret lands after a structural edit (SPEC §11.3): Tab and
// Shift+Tab keep its column, and a split puts it at the start of the new
// row, before the text that moved there.

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const LIST = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha one
*** Gamma three
*** Delta four
`

function editor(page: Page, title: string) {
  return page
    .locator('.outline-item-row[data-row-key] .block-editor-input', { hasText: new RegExp(`^${title}$`) })
    .first()
}

/** Put the caret `offset` characters into the row reading `title`. */
async function caretAt(page: Page, title: string, offset: number) {
  await editor(page, title).click()
  await page.evaluate(({ title, offset }) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = inPage([...document.querySelectorAll('.block-editor-input')].find((e) => e.textContent === title))
    const text = inPage(document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode())
    const range = document.createRange()
    range.setStart(text, offset)
    range.collapse(true)
    inPage(getSelection()).removeAllRanges()
    inPage(getSelection()).addRange(range)
  }, { title, offset })
}

/** The focused row's text, and the caret's offset in it. */
async function caret(page: Page) {
  return page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const sel = inPage(getSelection())
    const before = document.createRange()
    before.selectNodeContents(el)
    before.setEnd(inPage(sel.focusNode), sel.focusOffset)
    return { text: el.textContent, offset: before.toString().length }
  })
}

test.describe('caret after a structural edit', () => {
  test('Tab and Shift+Tab keep the caret where it was', async () => {
    const ws = await launchWith(LIST)
    try {
      const { page } = ws
      await page.locator('.sidebar-item-label', { hasText: 'Notebook' }).first().click()
      await caretAt(page, 'Gamma three', 3)

      // Read the caret only once the row has moved: before that, it is
      // still in the old row, where nothing has touched it yet.
      const nested = page.locator('.outline-item-children .block-editor-input', { hasText: /^Gamma three$/ })

      await page.keyboard.press('Tab')
      await expect(nested).toHaveCount(1)
      await expect.poll(() => caret(page)).toEqual({ text: 'Gamma three', offset: 3 })

      await page.keyboard.press('Shift+Tab')
      await expect(nested).toHaveCount(0)
      await expect.poll(() => caret(page)).toEqual({ text: 'Gamma three', offset: 3 })
    } finally {
      await ws.close()
    }
  })

  test('a split puts the caret at the start of the new row', async () => {
    const ws = await launchWith(LIST)
    try {
      const { page } = ws
      await page.locator('.sidebar-item-label', { hasText: 'Notebook' }).first().click()
      await caretAt(page, 'Delta four', 3)

      await page.keyboard.press('Enter')
      await expect.poll(() => caret(page)).toEqual({ text: 'ta four', offset: 0 })

      // What you type next goes before the text that moved.
      await page.keyboard.type('X')
      await expect(editor(page, 'Xta four')).toHaveCount(1)
    } finally {
      await ws.close()
    }
  })
})

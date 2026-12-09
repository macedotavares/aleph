// Cmd+Home and Cmd+End (backlog #151): the caret to the page's first row, at
// its start, or to its last, at its end, the last under an open row too;
// from a row's editor or with nothing focused.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { rowWithText } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Anchor chain
${drawer('pe151000-0000-4000-a000-000000000001')}*** Buoy lights
${drawer('pe151000-0000-4000-a000-000000000002')}*** Charts to buy
${drawer('pe151000-0000-4000-a000-000000000003')}*** Deck paint
${drawer('pe151000-0000-4000-a000-000000000004')}**** Primer first
${drawer('pe151000-0000-4000-a000-000000000005')}**** Two coats after
${drawer('pe151000-0000-4000-a000-000000000006')}`

/** The focused editor's text and where its caret stands in it. */
const caret = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    const sel = getSelection()
    if (!(el instanceof HTMLElement) || !el.isContentEditable || sel === null || sel.rangeCount === 0) return null
    const before = document.createRange()
    before.selectNodeContents(el)
    before.setEnd(sel.focusNode ?? el, sel.focusOffset)
    return { text: el.textContent.replace(/\u200b/gu, ''), at: before.toString().replace(/\u200b/gu, '').length }
  })

test('Cmd+End goes to the last row, under an open row too, and Cmd+Home to the first, from a row or from nothing', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // From a row's text, mid-word: the last row on the page, the caret at its end.
    await rowWithText(page, 'Buoy lights').locator('.block-editor-input').first().click()
    await page.keyboard.press('ControlOrMeta+End')
    await expect.poll(() => caret(page)).toEqual({ text: 'Deck paint', at: 10 })
    await page.keyboard.press('ControlOrMeta+Home')
    await expect.poll(() => caret(page)).toEqual({ text: 'Anchor chain', at: 0 })

    // The last row open: its last child is the page's last row.
    await rowWithText(page, 'Deck paint').locator('.block-editor-input').first().click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(rowWithText(page, 'Two coats after')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+Home')
    await expect.poll(() => caret(page)).toEqual({ text: 'Anchor chain', at: 0 })
    await page.keyboard.press('ControlOrMeta+End')
    await expect.poll(() => caret(page)).toEqual({ text: 'Two coats after', at: 15 })

    // With nothing focused.
    await page.keyboard.press('Escape')
    await expect.poll(() => caret(page)).toBeNull()
    await page.keyboard.press('ControlOrMeta+Home')
    await expect.poll(() => caret(page)).toEqual({ text: 'Anchor chain', at: 0 })
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+End')
    await expect.poll(() => caret(page)).toEqual({ text: 'Two coats after', at: 15 })
  } finally {
    await ws.close()
  }
})

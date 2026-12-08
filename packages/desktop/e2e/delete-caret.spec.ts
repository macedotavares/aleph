// A row deleted from its keys hands the caret to the end of the row above,
// as Backspace on an empty row does. It used to land at the start, so the
// next Backspace merged the row above into the one before it: in the
// 2026-09-28 repro, "Today" joined the tagged node "Eduardo".

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const { drawer } = madeAt(STAMP)
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Groceries
*** Eduardo  :pessoa:
${drawer('dc000000-0000-4000-a000-000000000001')}*** Today
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
`

test('Backspace through a mention row leaves the caret at the end of the row above', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await page.locator('.sidebar-item-label', { hasText: 'Notebook' }).first().click()
    await page.locator('.block-editor-input', { hasText: /^Today$/ }).first().click()
    await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const el = document.activeElement as HTMLElement
      const range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
      inPage(getSelection()).removeAllRanges()
      inPage(getSelection()).addRange(range)
    })
    await page.keyboard.press('Enter')
    // The new row takes the caret once it mounts.
    await page.waitForTimeout(400)
    await page.keyboard.type('@Edua', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Eduardo')
    await page.keyboard.press('Enter')
    await page.keyboard.type(' more', { delay: 40 })

    const rows = page.locator('.outline-item-row[data-row-key]')
    const withMention = await rows.count()
    for (let i = 0; i < 12 && (await rows.count()) === withMention; i++) {
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(150)
    }
    await expect(rows).toHaveCount(withMention - 1)

    const caret = await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const el = document.activeElement as HTMLElement
      const sel = inPage(getSelection())
      const before = document.createRange()
      before.selectNodeContents(el)
      before.setEnd(inPage(sel.focusNode), sel.focusOffset)
      return { text: el.textContent, offset: before.toString().length }
    })
    expect(caret).toEqual({ text: 'Today', offset: 5 })
  } finally {
    await ws.close()
  }
})

// Backspace beside a mention (docs/plans/pill-backspace.md).
//
// A row that trims to a sole link runs as a pill, spaces and all. Backspace
// used to select the pill from anywhere to its right, so the space between
// was never deleted. It now selects the pill only from right against it;
// with text between, the key takes the text first, as in any row.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { launchWith } from './workspace.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Groceries
*** Eduardo  :pessoa:
${drawer('dc000000-0000-4000-a000-000000000001')}*** Today
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
`

/** A new row under "Today", holding `before`, a mention of Eduardo and `after`. */
async function mentionRow(page: Page, before: string, after: string) {
  await page.locator('.sidebar-item-label', { hasText: 'Notebook' }).first().click()
  await page.locator('.block-editor-input', { hasText: /^Today$/ }).first().click()
  await page.keyboard.press('ControlOrMeta+ArrowRight')
  await page.keyboard.press('Enter')
  // The new row takes the caret once it mounts.
  await page.waitForTimeout(400)
  if (before) await page.keyboard.type(before, { delay: 40 })
  await page.keyboard.type('@Edua', { delay: 40 })
  await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Eduardo')
  await page.keyboard.press('Enter')
  if (after) await page.keyboard.type(after, { delay: 40 })
}

/** The focused editor's text, the caret anchor left out, and whether its pill is selected. */
async function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    return {
      text: (el.textContent ?? '').replaceAll('​', ''),
      pillSelected: el.querySelector('[data-selected="true"]') !== null,
    }
  })
}

test('Backspace takes the text, then the space, then the pill, then the row', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await mentionRow(page, '', ' more')
    await expect.poll(() => focused(page)).toEqual({ text: 'Eduardo more', pillSelected: false })
    const rows = page.locator('.outline-item-row[data-row-key]')
    const withMention = await rows.count()

    for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace')
    await expect.poll(() => focused(page)).toEqual({ text: 'Eduardo ', pillSelected: false })
    // The space, which the pill used to skip.
    await page.keyboard.press('Backspace')
    await expect.poll(() => focused(page)).toEqual({ text: 'Eduardo', pillSelected: false })
    await page.keyboard.press('Backspace')
    await expect.poll(() => focused(page)).toEqual({ text: 'Eduardo', pillSelected: true })
    // The pill goes, and the row it was all of goes with it.
    await page.keyboard.press('Backspace')
    await expect(rows).toHaveCount(withMention - 1)
    await expect.poll(() => focused(page)).toEqual({ text: 'Today', pillSelected: false })
  } finally {
    await ws.close()
  }
})

test('Delete from the start takes a leading space before the pill', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await mentionRow(page, ' ', '')
    await expect.poll(() => focused(page)).toEqual({ text: ' Eduardo', pillSelected: false })
    const rows = page.locator('.outline-item-row[data-row-key]')
    const withMention = await rows.count()

    // Cmd+← goes to the start of the line, before the space.
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.keyboard.press('Delete')
    await expect.poll(() => focused(page)).toEqual({ text: 'Eduardo', pillSelected: false })
    await page.keyboard.press('Delete')
    await expect.poll(() => focused(page)).toEqual({ text: 'Eduardo', pillSelected: true })
    await page.keyboard.press('Delete')
    await expect(rows).toHaveCount(withMention - 1)
  } finally {
    await ws.close()
  }
})

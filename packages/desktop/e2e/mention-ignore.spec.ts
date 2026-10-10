// A dismissed @ stays text (Miguel's ask of 2026-10-10): Escape, or the
// menu's Ignore row, closes the mention menu and marks that `@`, so no key
// after it opens the menu again, across the row's remounts; a new `@` opens
// it as before.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ROW = 'mi000000-0000-4000-a000-000000000001'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Note
${drawer(ROW)}*** Another row
`
const org = (dir: string) => readFileSync(join(dir, 'workspace.org'), 'utf8')

test('Escape and the Ignore row keep a typed @ as text, and the menu stays shut on it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const editor = page.locator(`.outline-item-row[data-row-block-id="${ROW}"] .block-editor-input`).first()
    const menu = page.locator('.mention-autocomplete-create')
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @home', { delay: 30 })
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(editor).toBeFocused()
    // Keys after it open nothing: the @ is text now.
    await page.keyboard.type(' office', { delay: 30 })
    await expect(menu).toHaveCount(0)
    await expect(editor).toHaveText('Note @home office')

    // A new @ opens the menu as before. With suggestions in the list, the
    // Ignore row is in view at the popup's foot; it does what Escape did.
    await page.keyboard.type(' @Ano', { delay: 30 })
    await expect(menu).toBeVisible()
    await expect(page.locator('.mention-autocomplete-item')).toHaveCount(1)
    await expect(page.locator('.mention-autocomplete-ignore')).toBeInViewport({ ratio: 1 })
    await page.locator('.mention-autocomplete-ignore').click()
    await expect(menu).toHaveCount(0)
    await page.keyboard.type('x', { delay: 30 })
    await expect(menu).toHaveCount(0)
    await expect.poll(() => org(ws.dir)).toContain('*** Note @home office @Anox\n')

    // The row remounted: the dismissed @ is still text.
    await gotoSection(page, 'Calendar')
    await gotoSection(page, 'Home')
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' more', { delay: 30 })
    await expect(menu).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

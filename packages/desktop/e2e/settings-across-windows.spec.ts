// The appearance, the text settings and the spellcheck switch set in one
// window reach every other window at once (W1; TASKS.md, 2026-10-09: the
// colours reached the other window only at its own next change). They
// live in the store the windows share, and the `storage` event carries a
// write to every other window.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ROW = 'sw000000-0000-4000-a000-000000000001'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row to write in
${drawer(ROW)}`

test('a setting changed in one window shows in the other at once', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Home')
    const opened = app.waitForEvent('window')
    await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')
      file?.submenu?.items.find((i) => i.label === 'New Window')?.click()
    })
    const second = await opened
    await second.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(second, 'Home')
    const root = second.locator('html')
    const editor = second.locator(`.outline-item-row[data-row-block-id="${ROW}"] .block-editor-input`).first()
    await expect(root).not.toHaveAttribute('data-text-size', /.*/)
    await expect(editor).toHaveAttribute('spellcheck', 'false')

    // The text size and the spellcheck switch, from the first window's Settings.
    await page.keyboard.press('Meta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    const field = (label: string) => page.locator('.settings-field', { has: page.locator('.settings-field-label', { hasText: label }) })
    await field('Text size').locator('.segmented-option', { hasText: 'Large' }).click()
    await expect(root).toHaveAttribute('data-text-size', 'large', { timeout: 5000 })
    await field('Spellcheck').locator('.segmented-option', { hasText: 'On' }).click()
    await expect(editor).toHaveAttribute('spellcheck', 'true', { timeout: 5000 })

    // The appearance, as Save writes it.
    await page.evaluate(() => {
      localStorage.setItem('aleph.appearance', JSON.stringify({ chromeHue: 120, chromeSat: 0.25, accentHue: 30, accentSat: 0.8322 }))
    })
    await expect.poll(() => root.evaluate((el) => el.style.getPropertyValue('--chrome-h')), { timeout: 5000 }).toBe('120')
    await expect.poll(() => root.evaluate((el) => el.style.getPropertyValue('--accent-h'))).toBe('30')
  } finally {
    await ws.close()
  }
})

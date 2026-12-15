// The workspace's settings set in one window reach every other window at
// once (W1; TASKS.md, 2026-10-09: the colours reached the other window only
// at its own next change): the text settings, the spellcheck switch, the
// colours, the Sidebar page, Calendar and Previews' read-ahead. The main
// process keeps them in the workspace's folder and tells every window of a
// change (docs/plans/v2-self-contained-workspace.md).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const ROW = 'sw000000-0000-4000-a000-000000000001'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row to write in
${drawer(ROW)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${ROW}][A row to write in]]
`

/** The workspace's settings file, as it is now. */
const settingsFile = (dir: string): unknown => JSON.parse(readFileSync(join(dir, '.aleph', 'settings.json'), 'utf8'))
const titles = (p: Page) => p.locator('.sidebar-section-title').allTextContents()
const rail = (p: Page, name: string) => p.locator('.settings-pane-nav .sidebar-item', { hasText: name }).click()

test('a setting changed in one window shows in the other at once', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    const opened = app.waitForEvent('window')
    await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')
      file?.submenu?.items.find((i) => i.label === 'New Window')?.click()
    })
    const second = await opened
    await second.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(second, 'Notebook')
    const root = second.locator('html')
    const editor = second.locator(`.outline-item-row[data-row-block-id="${ROW}"] .block-editor-input`).first()
    await expect(root).not.toHaveAttribute('data-text-size', /.*/)
    await expect(editor).toHaveAttribute('spellcheck', 'false')

    // The text size and the spellcheck switch, from the first window's Settings.
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    const field = (label: string) => page.locator('.settings-item', { has: page.locator('.settings-item-label', { hasText: label }) })
    await field('Text size').locator('.segmented-option', { hasText: 'Large' }).click()
    await expect(root).toHaveAttribute('data-text-size', 'large', { timeout: 5000 })
    await page.getByRole('switch', { name: 'Spellcheck' }).click()
    await expect(editor).toHaveAttribute('spellcheck', 'true', { timeout: 5000 })

    // The appearance, as Settings keeps it.
    await page.evaluate(() =>
      window.aleph.setWorkspaceSettings({ appearance: { chromeHue: 120, chromeSat: 0.25, chromeDepth: 0, accentHue: 30, accentSat: 0.8322 } }),
    )
    await expect.poll(() => root.evaluate((el) => el.style.getPropertyValue('--chrome-h')), { timeout: 5000 }).toBe('120')
    await expect.poll(() => root.evaluate((el) => el.style.getPropertyValue('--accent-h'))).toBe('30')

    // The Sidebar page: a list hidden in one window leaves the other's sidebar.
    await expect.poll(() => titles(second)).toContain('Pinned')
    await rail(page, 'Sidebar')
    await page.getByRole('switch', { name: 'Show Pinned' }).click()
    await expect.poll(() => titles(second), { timeout: 5000 }).not.toContain('Pinned')

    // Calendar: the other window's Calendar is one list of days.
    await rail(page, 'Calendar')
    await page.getByRole('switch', { name: 'Continuous scrolling' }).click()
    await gotoSection(second, 'Calendar')
    await expect(second.locator('.day-stream')).toBeVisible({ timeout: 5000 })

    // Previews' switch: the other window's Settings shows it as
    // this one leaves it.
    const previews = (p: Page) => p.getByRole('switch', { name: 'Add link previews automatically' })
    await second.keyboard.press('ControlOrMeta+,')
    await expect(second.locator('.settings-pane')).toBeVisible()
    await rail(second, 'Previews')
    await expect(previews(second)).toHaveAttribute('aria-checked', 'false')
    await rail(page, 'Previews')
    await previews(page).click()
    await expect(previews(second)).toHaveAttribute('aria-checked', 'true', { timeout: 5000 })

    // All of it kept in the workspace's folder.
    await expect.poll(() => settingsFile(ws.dir)).toMatchObject({
      text: { size: 'large' },
      spellcheck: true,
      appearance: { chromeHue: 120, accentHue: 30 },
      sidebar: { sections: [{ id: 'pinned', shown: false }, { id: 'recent', shown: true }] },
      calendar: { continuous: true },
      previews: { on: true },
    })
  } finally {
    await ws.close()
  }
})

// Custom shortcuts (K2, docs/plans/custom-shortcuts.md): Settings › Shortcuts
// records new keys for an action; they run it, the old keys do nothing, the
// palette shows them, a relaunch keeps them, and Reset all puts the
// defaults back.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** one two three
${drawer('cs000000-0000-4000-a000-000000000001')}`

const readOrg = (ws: Workspace) => workspaceText(ws.dir)

async function openShortcuts(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Shortcuts' }).click()
}

/** Select the row's last word, `count` characters. */
async function selectEnd(page: Page, count: number): Promise<void> {
  await page.locator('.block-editor-input', { hasText: /^one/ }).first().click()
  await page.keyboard.press('ControlOrMeta+ArrowRight')
  for (let i = 0; i < count; i++) await page.keyboard.press('Shift+ArrowLeft')
}

test('new keys for Bold run it, the old ones do nothing, and a relaunch keeps them', async () => {
  const ws = await launchWith(SOURCE)
  let { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openShortcuts(page)
    const bold = page.getByLabel('Bold keys')
    await expect(bold).toHaveText('⌘B')
    await bold.click()
    await expect(bold).toHaveText('Type the keys…')
    await page.keyboard.press('ControlOrMeta+Shift+B')
    await expect(bold).toHaveText('⇧⌘B')
    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-pane')).toHaveCount(0)

    // The old keys do nothing now.
    await selectEnd(page, 5)
    await page.keyboard.press('ControlOrMeta+b')
    await page.waitForTimeout(300)
    await expect(page.locator('.em-bold')).toHaveCount(0)
    // The new ones make bold.
    await page.keyboard.press('ControlOrMeta+Shift+B')
    await expect(page.locator('.em-bold')).toHaveText('three')
    await expect.poll(() => readOrg(ws)).toContain('*** one two *three*\n')

    // The palette shows them.
    await selectEnd(page, 3)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('bold')
    await expect(page.locator('.palette-item', { hasText: 'Bold' }).locator('.palette-item-keys')).toHaveText('⇧⌘B')
    await page.keyboard.press('Escape')

    // A relaunch keeps them; Reset all puts ⌘B back.
    page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await openShortcuts(page)
    await expect(page.getByLabel('Bold keys')).toHaveText('⇧⌘B')
    await page.getByRole('button', { name: 'Reset all' }).click()
    await expect(page.getByLabel('Bold keys')).toHaveText('⌘B')
  } finally {
    await ws.close()
  }
})

test('keys another action had move, and it says so', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openShortcuts(page)
    await page.getByLabel('Italic keys').click()
    await page.keyboard.press('ControlOrMeta+b')
    await expect(page.getByLabel('Italic keys')).toHaveText('⌘B')
    await expect(page.getByLabel('Bold keys')).toHaveText('None')
    await expect(page.locator('.shortcut-notice')).toHaveText('⌘B belonged to Bold, which has no keys now.')
    // Backspace leaves an action with none.
    await page.getByLabel('Underline keys').click()
    await page.keyboard.press('Backspace')
    await expect(page.getByLabel('Underline keys')).toHaveText('None')
  } finally {
    await ws.close()
  }
})

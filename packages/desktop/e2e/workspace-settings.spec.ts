// Settings › Workspace (docs/plans/workspace-settings.md): the workspace's
// own name and emoji, in `.aleph/settings.json` in its folder. The name shows
// in the switcher and the window's title, its folder keeping its own; the
// emoji beside it; both outlive a relaunch.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

async function openWorkspacePage(page: Page): Promise<void> {
  await page.keyboard.press('Meta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Workspace' }).click()
  await expect(page.locator('.settings-pane-title')).toHaveText('Workspace')
}

const trigger = (page: Page) => page.locator('.sidebar-workspace-trigger')

test('a name and an emoji set in Settings show in the switcher and the title, and outlive a relaunch', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  let { page } = ws
  const file = join(ws.dir, '.aleph', 'settings.json')
  const title = () => ws.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getTitle()))
  try {
    // The folder's own name until one is given, and nothing written.
    const folder = (await trigger(page).locator('.sidebar-workspace-trigger-name').innerText()).trim()
    await expect.poll(title).toContain(folder)
    expect(existsSync(file)).toBe(false)

    await openWorkspacePage(page)
    const name = page.getByLabel('Workspace name')
    await expect(name).toHaveAttribute('placeholder', folder)
    await name.fill('Notas de casa')
    await name.press('Enter')
    await expect(trigger(page).locator('.sidebar-workspace-trigger-name')).toHaveText('Notas de casa')
    await expect.poll(title).toContain('Notas de casa')

    // The character picker types into the page's own field.
    await page.getByLabel('Workspace emoji').focus()
    await page.keyboard.insertText('🦊')
    await expect(trigger(page).locator('.sidebar-workspace-trigger-emoji')).toHaveText('🦊')
    await expect(page.locator('.settings-workspace-emoji')).toHaveText('🦊')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ name: 'Notas de casa', emoji: '🦊' })

    page = await ws.relaunch()
    await expect(trigger(page).locator('.sidebar-workspace-trigger-name')).toHaveText('Notas de casa')
    await expect(trigger(page).locator('.sidebar-workspace-trigger-emoji')).toHaveText('🦊')

    // Taken off, the folder's name and no emoji again; the file keeps nothing.
    await openWorkspacePage(page)
    await page.getByLabel('Remove the emoji').click()
    await page.getByLabel('Workspace name').fill('')
    await page.getByLabel('Workspace name').press('Enter')
    await expect(trigger(page).locator('.sidebar-workspace-trigger-name')).toHaveText(folder)
    await expect(trigger(page).locator('.sidebar-workspace-trigger-emoji')).toHaveCount(0)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({})
  } finally {
    await ws.close()
  }
})

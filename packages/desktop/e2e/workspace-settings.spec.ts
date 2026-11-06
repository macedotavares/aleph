// Settings › Workspace (docs/plans/workspace-settings.md): the workspace's
// own name and emoji, in `.aleph/settings.json` in its folder. The name shows
// in the switcher and the window's title, its folder keeping its own; the
// emoji beside it; both outlive a relaunch. The rest of its settings live
// there too (docs/plans/v2-self-contained-workspace.md): a folder opened with
// none starts from the open workspace's, its name its own, and each keeps
// its own after.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { launchWith, ONE_PROPERTY_ONE_TAG, writeWorkspaceText } from './workspace.js'
import { centreBelow, elementInk, textInk } from './ink.js'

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
    // The folder's own name until one is given, and nothing written but
    // the home time zone the open records (docs/plans/home-time-zone.md).
    const folder = (await trigger(page).locator('.sidebar-workspace-trigger-name').innerText()).trim()
    await expect.poll(title).toContain(folder)
    expect(existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object) : []).toEqual(['timeZone'])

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
    // Its remove button sits inside its box (your Inbox, 2026-10-28), on the
    // emoji's line, as far from the box's right as the emoji from its left.
    const emojiBox = (await page.locator('.settings-workspace-emoji').boundingBox())!
    const removeBox = (await page.getByLabel('Remove the emoji').boundingBox())!
    expect(removeBox.x).toBeGreaterThan(emojiBox.x)
    expect(removeBox.x + removeBox.width).toBeLessThan(emojiBox.x + emojiBox.width)
    expect(removeBox.y).toBeGreaterThan(emojiBox.y)
    expect(removeBox.y + removeBox.height).toBeLessThan(emojiBox.y + emojiBox.height)
    const emojiInk = await textInk(page, page.locator('.settings-workspace-emoji'), '🦊')
    const removeInk = await elementInk(page, page.locator('.settings-workspace-emoji-remove .icon'), 0)
    expect(Math.abs(centreBelow(emojiInk, removeInk))).toBeLessThan(0.75)
    expect(Math.abs(emojiInk.left - emojiBox.x - (emojiBox.x + emojiBox.width - removeInk.right))).toBeLessThan(1)
    // A window shows a change at once; the main process keeps it just after.
    await expect.poll(() => JSON.parse(readFileSync(file, 'utf8'))).toEqual({ name: 'Notas de casa', emoji: '🦊', timeZone: expect.any(String) })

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
    await expect.poll(() => JSON.parse(readFileSync(file, 'utf8'))).toEqual({ timeZone: expect.any(String) })
  } finally {
    await ws.close()
  }
})

test('the emoji button opens the picker with no caret beside it', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    // The OS's picker is out of the test's reach: its call does nothing here.
    await ws.app.evaluate(({ app }) => {
      app.showEmojiPanel = () => {}
    })
    await openWorkspacePage(page)
    await page.locator('.settings-workspace-emoji').click()
    // The picker types into a field of the page's own, which has the focus
    // and draws no caret: the picker's popover alone shows.
    await expect(page.getByLabel('Workspace emoji')).toBeFocused()
    await page.waitForTimeout(400)
    const carets = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.drawn-caret')].filter((c) => {
        const cs = getComputedStyle(c)
        return cs.display !== 'none' && cs.visibility !== 'hidden' && c.getBoundingClientRect().height > 0
      }).length,
    )
    expect(carets).toBe(0)
  } finally {
    await ws.close()
  }
})

test('a folder opened with no settings starts from the open workspace’s, and each keeps its own after', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  const hue = () => page.locator('html').evaluate((el) => el.style.getPropertyValue('--chrome-h'))
  const tint = (chromeHue: number) => ({ chromeHue, chromeSat: 0.25, chromeDepth: 0, accentHue: 30, accentSat: 0.8322 })
  const switchTo = async (name: string) => {
    await trigger(page).click()
    await page
      .locator('.recent-workspace')
      .filter({ has: page.locator('.recent-workspace-name', { hasText: name }) })
      .first()
      .click()
    await expect(trigger(page).locator('.sidebar-workspace-trigger-name')).toHaveText(name, { timeout: 30_000 })
  }
  try {
    await page.evaluate((appearance) => window.aleph.setWorkspaceSettings({ name: 'Casa', appearance }), tint(120))
    await expect.poll(hue).toBe('120')

    // A second workspace on the recent list, a folder of its own with no settings.
    const other = join(ws.dir, 'other')
    mkdirSync(other)
    writeWorkspaceText(other, '')
    const configPath = join(ws.dir, 'userdata', 'config.json')
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as { workspaceDir: string }
    writeFileSync(configPath, JSON.stringify({ ...config, recentWorkspaces: [config.workspaceDir, other] }), 'utf8')

    // It opens in the open workspace's colours, its name its folder's.
    await switchTo('other')
    await expect.poll(hue).toBe('120')
    expect(JSON.parse(readFileSync(join(other, '.aleph', 'settings.json'), 'utf8'))).toEqual({ appearance: tint(120), timeZone: expect.any(String) })

    // Its own colours from then on, and the first keeps its.
    await page.evaluate((appearance) => window.aleph.setWorkspaceSettings({ appearance }), tint(200))
    await expect.poll(hue).toBe('200')
    await switchTo('Casa')
    await expect.poll(hue).toBe('120')
    await switchTo('other')
    await expect.poll(hue).toBe('200')
  } finally {
    await ws.close()
  }
})

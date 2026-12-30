// Giving a command keys another one has (backlog #1735): the row asks first,
// Cancel and Escape change nothing, confirming moves the keys, and the
// palette, Settings and the app menu follow, through a relaunch.

import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { centreBelow, textInk } from './ink.js'
import { drawer } from '../test-support/org-headings.js'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** one two three
${drawer('cs000000-0000-4000-a000-000000000001')}`

const onMac = process.platform === 'darwin'
const cmdT = onMac ? '⌘T' : 'Ctrl+T'

async function openShortcuts(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Shortcuts' }).click()
}

/** The app menu's accelerator for each item named, null for one with none. */
const accelerators = (ws: Workspace, labels: string[]) =>
  ws.app.evaluate(({ Menu }, wanted) => {
    const all: Array<{ label: string; accelerator: unknown }> = []
    const walk = (items: Electron.MenuItem[]) => {
      for (const i of items) {
        all.push({ label: i.label, accelerator: i.accelerator })
        if (i.submenu) walk(i.submenu.items)
      }
    }
    walk(Menu.getApplicationMenu()?.items ?? [])
    return wanted.map((label) => (all.find((i) => i.label === label)?.accelerator as string | null | undefined) ?? null)
  }, labels)

const paletteKeys = async (page: Page, name: string): Promise<Locator> => {
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(name.toLowerCase())
  const item = page.locator('.palette-item', { has: page.getByText(name, { exact: true }) })
  await expect(item).toBeVisible()
  return item.locator('.palette-item-keys')
}

test('a held key asks first, and moving it reaches the palette, Settings and the menu', async () => {
  const ws = await launchWith(SOURCE)
  let { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    expect(await accelerators(ws, ['New Tab'])).toEqual(['CommandOrControl+T'])
    // The menu's keys are held while keys are recorded, or Cmd+T would open a tab.
    await ws.app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0]?.webContents
      if (contents === undefined) return
      const set = contents.setIgnoreMenuShortcuts.bind(contents)
      const kept = globalThis as { held?: boolean[] }
      kept.held = []
      contents.setIgnoreMenuShortcuts = (on) => {
        kept.held?.push(on)
        set(on)
      }
    })
    const held = () => ws.app.evaluate(() => (globalThis as { held?: boolean[] }).held)
    await openShortcuts(page)
    const addTag = page.getByLabel('Add tag keys')
    const newTab = page.getByLabel('New tab keys', { exact: true })
    const ask = page.locator('.shortcut-ask')
    const question = `${cmdT} belongs to New tab. Use it for Add tag instead?`
    const give = async () => {
      await addTag.click()
      await page.keyboard.press('ControlOrMeta+t')
      await expect(ask).toHaveText(question)
    }
    const unchanged = async () => {
      await expect(ask).toHaveCount(0)
      await expect(newTab).toHaveText(cmdT)
      expect(await accelerators(ws, ['New Tab'])).toEqual(['CommandOrControl+T'])
    }

    await addTag.click()
    await expect.poll(held).toEqual([true])
    await page.keyboard.press('Escape')
    await expect.poll(held).toEqual([true, false])
    await give()
    await expect(newTab).toHaveText(cmdT)
    await page.getByRole('button', { name: 'Cancel' }).click()
    await unchanged()
    await give()
    await page.keyboard.press('Escape')
    await unchanged()
    await expect(page.locator('.settings-pane')).toBeVisible()
    await give()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Shortcuts' }).click()
    await unchanged()

    // The question's two buttons stand on one line, centred on the row's words, both themes.
    await give()
    const row = page.locator('.settings-item', { has: ask })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await row.scrollIntoViewIfNeeded()
      const cancel = row.getByRole('button', { name: 'Cancel' })
      const use = row.getByRole('button', { name: 'Use it here' })
      expect(Math.abs(centreBelow(await textInk(page, cancel, 'C'), await textInk(page, use, 'U'))), `${theme}: the two words`).toBeLessThanOrEqual(0.75)
      const text = await row.locator('.settings-item-text').boundingBox()
      const button = await use.boundingBox()
      if (text === null || button === null) throw new Error('the row is not drawn')
      expect(Math.abs(button.y + button.height / 2 - (text.y + text.height / 2)), `${theme}: the buttons on the text`).toBeLessThanOrEqual(0.75)
      const shots = process.env['SHOTS']
      if (shots !== undefined) await page.screenshot({ path: join(shots, `ask-${theme}.png`) })
    }
    await page.evaluate(() => {
      document.documentElement.removeAttribute('data-theme')
    })

    await page.getByRole('button', { name: 'Use it here' }).click()
    await expect(addTag).toHaveText(cmdT)
    await expect(newTab).toHaveText('None')
    await expect.poll(() => accelerators(ws, ['New Tab', 'Close Tab'])).toEqual([null, 'CommandOrControl+W'])

    // A menu command rebound shows its new key, and the window runs it once.
    await page.getByLabel('New tab keys', { exact: true }).click()
    await page.keyboard.press('ControlOrMeta+j')
    await expect.poll(() => accelerators(ws, ['New Tab'])).toEqual(['CommandOrControl+J'])
    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-pane')).toHaveCount(0)
    await page.locator('.block-editor-input', { hasText: /^one/ }).first().click()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(await paletteKeys(page, 'New tab')).toHaveText(onMac ? '⌘J' : 'Ctrl+J')
    await expect(await paletteKeys(page, 'Add tag')).toHaveText(cmdT)
    await page.keyboard.press('Escape')
    // New tab starts at the search box.
    await page.evaluate(() => {
      const w = window as { asked?: number }
      w.asked = 0
      window.addEventListener('aleph:new-tab', () => {
        w.asked = (w.asked ?? 0) + 1
      })
    })
    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.locator('.global-search-modal')).toBeVisible()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => (window as { asked?: number }).asked)).toBe(1)

    // A relaunch: the menu is right from the start.
    page = await ws.relaunch()
    await expect.poll(() => accelerators(ws, ['New Tab', 'Close Tab'])).toEqual(['CommandOrControl+J', 'CommandOrControl+W'])
  } finally {
    await ws.close()
  }
})

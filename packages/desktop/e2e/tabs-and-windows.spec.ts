// Tabs and a second window (W1, docs/plans/tabs-and-windows.md): a view
// per tab, each with its own Back and Forward; the tab bar shows from two
// tabs; Ctrl+Tab steps between them; a new tab starts at the search box
// (2026-10-16); a second window, from File › New Window, sees what the first
// writes.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PROJECT = 'w1000000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(PROJECT)}**** A step
${drawer('w1000000-0000-4000-a000-000000000002')}*** Notes
${drawer('w1000000-0000-4000-a000-000000000003')}`

const text = (page: Page, s: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${s}$`) }).first()
const tabs = (page: Page) => page.locator('.titlebar-tab .titlebar-tab-title')

test('a row opens in a new tab; each tab keeps its view; Ctrl+Tab steps; × closes', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await expect(page.locator('.titlebar-tabs')).toHaveCount(0)

    await text(page, 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    await expect(tabs(page)).toHaveText(['Home', 'Project'])
    await expect(page.locator('.hoist-title')).toHaveText('Project')
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Project')
    // A tab is as tall as the titlebar's buttons, on their line.
    const tab = (await page.locator('.titlebar-tab').first().boundingBox())!
    const back = (await page.locator('.main-titlebar .titlebar-btn[aria-label="Back"]').boundingBox())!
    expect([tab.y, tab.height]).toEqual([back.y, back.height])

    // The first tab kept its view.
    await page.keyboard.press('Control+Tab')
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Home')
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    await expect(text(page, 'Notes')).toBeVisible()

    // + opens the search box, as Arc's new tab does; Escape leaves no tab.
    const search = page.locator('.global-search-modal')
    await page.locator('.titlebar-tab-new').click()
    await expect(search).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(search).toHaveCount(0)
    await expect(tabs(page)).toHaveText(['Home', 'Project'])
    // What it opens goes to a new tab, beside the one showing.
    await page.locator('.titlebar-tab-new').click()
    await page.keyboard.type('Notes')
    await expect(page.locator('.global-search-item--selected')).toContainText('Notes')
    await page.keyboard.press('Enter')
    await expect(tabs(page)).toHaveText(['Home', 'Notes', 'Project'])
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Notes')
    await expect(page.locator('.hoist-title')).toHaveText('Notes')

    // Closing the active tab shows its neighbour; down to one, the bar goes.
    await page.locator('.titlebar-tab.is-active .titlebar-tab-close').click()
    await expect(tabs(page)).toHaveText(['Home', 'Project'])
    // A tab's × shows under the pointer.
    const home = page.locator('.titlebar-tab', { hasText: 'Home' })
    await home.hover()
    await home.locator('.titlebar-tab-close').click()
    await expect(page.locator('.titlebar-tabs')).toHaveCount(0)
    // Notes' title may still be leaving (the title's morph) as Project's shows.
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(page.locator('.hoist-title')).toHaveText('Project')
  } finally {
    await ws.close()
  }
})

test('a tab shows as active from the press, while the page fades to it', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await text(page, 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('Project')
    // The bar's active tab, read at the click and a frame on: the press is
    // answered at once, where the bar waited for the page (your recording,
    // 2026-10-17).
    const home = (await page.locator('.titlebar-tab', { hasText: 'Home' }).boundingBox())!
    const seen = page.evaluate(() => new Promise<string[]>((resolve) => {
      const read = () => document.querySelector('.titlebar-tab.is-active .titlebar-tab-title')?.textContent ?? ''
      document.addEventListener('click', () => {
        const at = [read()]
        requestAnimationFrame(() => { at.push(read()); resolve(at) })
      }, { once: true })
    }))
    await page.mouse.click(home.x + 12, home.y + home.height / 2)
    expect(await seen).toEqual(['Home', 'Home'])
    await expect(page.locator('.hoist-title')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a row opened in a new tab keeps the path it has where it stands', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await text(page, 'Project').click()
    await page.keyboard.press('Meta+Period')
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(page.locator('.hoist-title')).toHaveText('Project')
    // From its row menu: the step walked to, Home › Project above it, as a
    // hoist from here would show it (your Inbox, 2026-10-17).
    await text(page, 'A step').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    await expect(page.locator('.titlebar-tab.is-active .titlebar-tab-title')).toHaveText('A step')
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveText(['Home', 'Project'])
  } finally {
    await ws.close()
  }
})

test("the File menu's New Tab (Cmd+T) opens the search box too, and Cmd+Shift+T tags a row", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Home')
    // The menu takes Cmd+T before the window, so its item is pressed here.
    await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')
      file?.submenu?.items.find((i) => i.label === 'New Tab')?.click()
    })
    await expect(page.locator('.global-search-modal')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.titlebar-tabs')).toHaveCount(0)

    await text(page, 'Notes').click()
    await page.keyboard.press('Meta+Shift+t')
    await expect(page.locator('.block-tag-input')).toBeFocused()
  } finally {
    await ws.close()
  }
})

test('a second window sees what the first writes', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Home')
    const next = app.waitForEvent('window')
    await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')
      file?.submenu?.items.find((i) => i.label === 'New Window')?.click()
    })
    const second = await next
    await second.waitForSelector('.sidebar-item-label', { timeout: 30_000 })
    await gotoSection(second, 'Home')
    await expect(text(second, 'Notes')).toBeVisible()

    // An edit in the first window reaches the second.
    await text(page, 'Notes').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' for Friday')
    await expect(text(second, 'Notes for Friday')).toBeVisible({ timeout: 10_000 })

    // The theme is the app's (your answer of 2026-10-09): set in the second
    // window, the first takes it at once, page and sidebar, and its own
    // Settings say so; set back in the first, the second follows.
    const theme = (p: Page) => p.evaluate(() => document.documentElement.getAttribute('data-theme'))
    await second.getByRole('button', { name: 'Profile and settings' }).click()
    await second.getByRole('menuitem', { name: 'Settings…' }).click()
    await second.getByRole('radio', { name: 'Dark' }).click()
    await expect.poll(() => theme(second)).toBe('dark')
    await expect.poll(() => theme(page)).toBe('dark')
    await page.getByRole('button', { name: 'Profile and settings' }).click()
    await page.getByRole('menuitem', { name: 'Settings…' }).click()
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
    await page.getByRole('radio', { name: 'Light' }).click()
    await expect.poll(() => theme(page)).toBe('light')
    await expect.poll(() => theme(second)).toBe('light')
    await expect(second.getByRole('radio', { name: 'Light' })).toBeChecked()
  } finally {
    await ws.close()
  }
})

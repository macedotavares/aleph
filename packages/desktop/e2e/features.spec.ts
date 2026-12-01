// Settings › Features (backlog 01a1ee41, your answers of 2026-11-18): the
// Graph and the Map, each turned off on this computer, leave no trace: no
// sidebar row, no Cmd+digit (the others close up), no Go to in the palette,
// no Show in graph in a row's menu, no Map group in Settings › Places. The
// Graph turned on again is built before its switch answers.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const sidebarRow = (page: Page, name: string) => page.locator('.sidebar-sections .sidebar-item', { hasText: new RegExp(`^${name}`) })
const active = (page: Page) => page.locator('.sidebar-item--active').first()

async function setFeature(page: Page, name: 'Graph' | 'Map', on: boolean) {
  await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Features' }).click()
  const toggle = page.locator('.settings-pane').getByRole('switch', { name })
  await expect(toggle).toHaveAttribute('aria-checked', on ? 'false' : 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', on ? 'true' : 'false')
  await expect(toggle).toBeEnabled()
  await page.getByRole('button', { name: 'Close settings' }).click()
  await expect(page.locator('.settings-pane')).toHaveCount(0)
}

async function paletteNames(page: Page, query: string): Promise<string[]> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(query, { delay: 20 })
  await page.waitForTimeout(300)
  const names = await page.locator('.palette-item .palette-item-name').allTextContents()
  await page.keyboard.press('Escape')
  return names
}

test('the Graph turned off leaves no trace, the keys close up, and it comes back built', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(sidebarRow(page, 'Graph')).toHaveCount(1)
    await setFeature(page, 'Graph', false)

    await expect(sidebarRow(page, 'Graph')).toHaveCount(0)
    await expect(sidebarRow(page, 'Map')).toHaveCount(1)
    // Cmd+3 is the Map's now.
    await page.keyboard.press('ControlOrMeta+3')
    await expect(active(page)).toHaveText(/^Map/)
    await gotoSection(page, 'Notebook')
    expect(await paletteNames(page, 'graph')).not.toContain('Graph')
    expect(await paletteNames(page, 'show in graph')).not.toContain('Show in graph')
    await gotoSection(page, 'Library')
    await page.locator('.block-editor-input', { hasText: 'Write the thing' }).first().click({ button: 'right' })
    await expect(page.locator('.block-context-menu')).toBeVisible()
    await expect(page.locator('.block-context-menu-item', { hasText: 'Show in graph' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    await setFeature(page, 'Graph', true)
    await expect(sidebarRow(page, 'Graph')).toHaveCount(1)
    await page.keyboard.press('ControlOrMeta+3')
    await expect(active(page)).toHaveText(/^Graph/)
    await expect(page.locator('.graph-keeper[data-showing="true"]')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('the Map turned off leaves the sidebar, the keys, the palette and Settings › Places, and a page on it goes to the Notebook', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+4')
    await expect(active(page)).toHaveText(/^Map/)
    await setFeature(page, 'Map', false)
    // The page that showed it goes to the Notebook.
    await expect(active(page)).toHaveText(/^Notebook/)
    await expect(sidebarRow(page, 'Map')).toHaveCount(0)
    await expect(page.locator('.map-keeper')).toHaveCount(0)
    // Cmd+4 is the Library's now.
    await page.keyboard.press('ControlOrMeta+4')
    await expect(page.locator('.hoist-title, .section-title').first()).toHaveText(/Library/)
    expect(await paletteNames(page, 'map')).not.toContain('Map')
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    await expect(page.locator('.settings-pane .settings-group-title', { hasText: /^Map$/ })).toHaveCount(0)
    await page.getByRole('button', { name: 'Close settings' }).click()
    await setFeature(page, 'Map', true)
    await expect(sidebarRow(page, 'Map')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

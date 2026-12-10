// The tabs a window comes back with (backlog #141, your answer of
// 2026-12-02): Cmd+Opt+T brings back the tab closed last, where it stood,
// and a relaunch opens on the window's tabs and the side pane as they were
// left. A second window keeps nothing.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-12-09 Wed 09:00]'
const { drawer } = madeAt(STAMP)
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour plan
${drawer('k1410000-0000-4000-a000-000000000001')}**** A first step
${drawer('k1410000-0000-4000-a000-000000000002')}*** Reading list
${drawer('k1410000-0000-4000-a000-000000000003')}*** Garden notes
${drawer('k1410000-0000-4000-a000-000000000004')}`

const tabs = (page: Page) => page.locator('.main-titlebar .titlebar-tab .titlebar-tab-title')
const front = (page: Page) => page.locator('.main-titlebar .titlebar-tab.is-active .titlebar-tab-title')
const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const side = (page: Page) => page.locator('.side-pane')
const row = (scope: Locator, title: string) =>
  scope.locator('.outline-item-row[data-row-key]', { has: scope.page().locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }) }).first()

async function fromRowMenu(page: Page, title: string, item: string) {
  await row(main(page), title).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: item }).click()
}

test('Cmd+Opt+T brings back the tab closed last, where it stood, with its page', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await fromRowMenu(page, 'Harbour plan', 'Open in new tab')
    // Back on the first tab: Notebook in the new one returns to the page walked to there.
    await page.locator('.main-titlebar .titlebar-tab', { hasText: 'Notebook' }).click()
    await expect(front(page)).toHaveText('Notebook')
    await fromRowMenu(page, 'Reading list', 'Open in new tab')
    await expect(tabs(page)).toHaveText(['Notebook', 'Reading list', 'Harbour plan'])

    await page.locator('.main-titlebar .titlebar-tab', { hasText: 'Reading list' }).hover()
    await page.getByRole('button', { name: 'Close Reading list' }).click()
    await expect(tabs(page)).toHaveText(['Notebook', 'Harbour plan'])

    await page.keyboard.press('ControlOrMeta+Alt+KeyT')
    await expect(tabs(page)).toHaveText(['Notebook', 'Reading list', 'Harbour plan'])
    await expect(front(page)).toHaveText('Reading list')
    await expect(page.locator('.hoist-title')).toHaveText(['Reading list'])

    // Nothing more to bring back: the key does nothing.
    await page.keyboard.press('ControlOrMeta+Alt+KeyT')
    await expect(tabs(page)).toHaveText(['Notebook', 'Reading list', 'Harbour plan'])
  } finally {
    await ws.close()
  }
})

test('a relaunch opens on the tabs and the side pane as they were left', async () => {
  const ws = await launchWith(SOURCE)
  try {
    let page = ws.page
    await gotoSection(page, 'Notebook')
    await fromRowMenu(page, 'Garden notes', 'Open to the side')
    await expect(side(page).locator('.hoist-title')).toHaveText(['Garden notes'])
    await fromRowMenu(page, 'Harbour plan', 'Open in new tab')
    await expect(tabs(page)).toHaveText(['Notebook', 'Harbour plan'])
    await expect(front(page)).toHaveText('Harbour plan')

    page = await ws.relaunch()
    await expect(tabs(page)).toHaveText(['Notebook', 'Harbour plan'])
    await expect(front(page)).toHaveText('Harbour plan')
    await expect(main(page).locator('.hoist-title')).toHaveText(['Harbour plan'])
    await expect(row(main(page), 'A first step')).toBeVisible()
    await expect(side(page).locator('.hoist-title')).toHaveText(['Garden notes'])

    // The side pane closed stays closed.
    await side(page).getByRole('button', { name: 'Close the side pane' }).click()
    await expect(side(page)).toHaveCount(0)
    page = await ws.relaunch()
    await expect(front(page)).toHaveText('Harbour plan')
    await expect(side(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

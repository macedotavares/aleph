// The tips again (#72, docs/plans/tips-again.md): Settings › Workspace puts
// the tips Aleph ships with back in the Notebook, under one row titled Tips.
// The press closes Settings and opens the row's page with every tip on it;
// the Notebook ends with the row, and the files hold it; ⌘Z takes it away.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'

const rowText = (page: Page, text: string) =>
  page.locator('.app-main:not(.app-main--side) .outline-item-row .block-editor-input', { hasText: new RegExp(`^${text}$`) })

test('Put back in Settings › Workspace puts the tips under a Tips row in the Notebook, and ⌘Z takes them away', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    expect(workspaceText(ws.dir)).not.toContain('Dune')

    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Workspace' }).click()
    const row = page.locator('.settings-item', { hasText: 'Puts the tips Aleph ships with back in the Notebook.' })
    await row.getByRole('button', { name: 'Put back' }).click()

    // Settings closes and the Tips page opens, every tip on it.
    await expect(page.locator('.settings-pane')).toHaveCount(0)
    await expect(page.locator('.app-main:not(.app-main--side) .hoist-title')).toContainText('Tips')
    await expect(rowText(page, 'This node is tagged idea')).toHaveCount(1)
    await expect(rowText(page, 'Dune')).toHaveCount(1)
    await expect(rowText(page, 'Nodes tagged idea')).toHaveCount(1)

    // The files hold it: a Tips row with Dune tagged book and the search node under it.
    await expect.poll(() => workspaceText(ws.dir), { timeout: 10_000 }).toMatch(/\n\*+ Tips\n/)
    const text = workspaceText(ws.dir)
    expect(text).toMatch(/\*+ Dune +:book:/)
    expect(text).toContain(':KIND: search')

    // Up to the Notebook, by the page's crumb: it ends with the Tips row; ⌘Z takes it back.
    const main = '.app-main:not(.app-main--side)'
    await page.locator(`${main} .breadcrumb-bar .crumb`).first().click()
    await page.waitForFunction((sel) => document.querySelector(sel) === null, `${main} .hoist-title`)
    await expect(rowText(page, 'Tips')).toHaveCount(1)
    await expect(page.locator(`${main} .outline-item-row .block-editor-input`).last()).toHaveText('Tips')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(rowText(page, 'Tips')).toHaveCount(0)
    await expect.poll(() => workspaceText(ws.dir), { timeout: 10_000 }).not.toContain('Dune')
  } finally {
    await ws.close()
  }
})

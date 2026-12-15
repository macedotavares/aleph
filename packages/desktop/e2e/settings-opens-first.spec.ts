// Settings opens on the first item of its sidebar, whatever that item is (backlog #1614).

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

test('the Settings window opens on the first row of its rail', async () => {
  const ws = await launchWith(`* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`)
  const { page } = ws
  try {
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    const first = (await page.locator('.settings-pane-nav .sidebar-item').first().innerText()).trim()
    await expect(page.locator('.settings-pane-nav .sidebar-item--active')).toHaveText(first)
    await expect(page.locator('.settings-pane-title')).toHaveText(first)
  } finally {
    await ws.close()
  }
})

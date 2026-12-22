// The update button (docs/plans/test-releases.md, backlog #1677): once a new
// version is downloaded it shows at the title bar's right end, "Restart to
// update"; with none ready it shows nothing. Settings › About › Updates says
// where the service stands and keeps Update automatically. The service is off
// under test (`ALEPH_UPDATES=0`), so a state is given to it
// (`ALEPH_UPDATE_STATE`). The real download and the restart into a signed
// build are checked by hand on the first release (the plan's Tests).

import { expect, test, type Page } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const READY = JSON.stringify({ phase: 'ready', version: '0.2.0' })

async function openAbout(page: Page) {
  await page.keyboard.press('ControlOrMeta+,')
  await expect(page.locator('.settings-pane')).toBeVisible()
  await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'About' }).click()
}

test('a downloaded version shows Restart to update at the title bar, and nothing shows before', async () => {
  const idle = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    await expect(idle.page.locator('.main-titlebar')).toBeVisible()
    await expect(idle.page.getByTestId('update-button')).toHaveCount(0)
  } finally {
    await idle.close()
  }
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_UPDATE_STATE: READY } })
  try {
    const button = ws.page.getByTestId('update-button')
    await expect(button).toBeVisible()
    await expect(button).toHaveText('Restart to update')
    // At the bar's right end: right of the tabs, inside the bar.
    const bar = await ws.page.locator('.main-titlebar').boundingBox()
    const at = await button.boundingBox()
    expect(bar).not.toBeNull()
    expect(at).not.toBeNull()
    if (bar !== null && at !== null) {
      expect(at.x + at.width).toBeLessThanOrEqual(bar.x + bar.width + 1)
      expect(at.x).toBeGreaterThan(bar.x + bar.width / 2)
    }
  } finally {
    await ws.close()
  }
})

test("the button's tooltip says to restart Aleph to install the version", async () => {
  // Your words of 2026-12-22, in place of "Aleph restarts to install it."
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_UPDATE_STATE: READY } })
  try {
    await ws.page.getByTestId('update-button').hover()
    await expect(ws.page.locator('.app-tooltip')).toHaveText('Version 0.2.0 is ready. Restart Aleph to install it.')
  } finally {
    await ws.close()
  }
})

test('About › Updates says where the service stands and keeps Update automatically', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_UPDATE_STATE: READY } })
  try {
    await openAbout(ws.page)
    const pane = ws.page.locator('.settings-pane')
    await expect(pane.getByText('Version 0.2.0 is ready. Aleph installs it when you restart.')).toBeVisible()
    await expect(pane.getByRole('button', { name: 'Restart to update' })).toBeVisible()
    // This build can't update itself under test, so the switch is held still.
    await expect(pane.getByRole('switch', { name: 'Update automatically' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

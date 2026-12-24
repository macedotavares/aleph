// Escape closes the topmost overlay alone (backlog #1864): a dialog or a
// popover opened over the Settings window takes the first Escape, Settings
// the second. One rule for every overlay, through lib/overlay-stack.ts.

import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`

test('Escape in the clean-up dialog closes the dialog and leaves Settings open; the next closes Settings', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    // A file no node links to, so Storage offers Clean up.
    mkdirSync(join(ws.dir, 'assets'), { recursive: true })
    writeFileSync(join(ws.dir, 'assets', 'unused.txt'), 'nothing links here')
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav button', { hasText: 'Storage' }).click()
    await page.locator('.settings-item .btn', { hasText: 'Clean up…' }).click()
    await expect(page.locator('.confirm-dialog')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.locator('.confirm-dialog')).toHaveCount(0)
    await expect(page.locator('.settings-pane')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-pane')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('Escape in a popover over Settings closes the popover alone; the next closes Settings', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'PDFs' }).click()
    await page.locator('.settings-default-tag').click()
    await expect(page.locator('.picker-search')).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(page.locator('.picker-search')).toHaveCount(0)
    await expect(page.locator('.settings-pane')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-pane')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// Escape closes the topmost overlay alone (backlog #1864): a dialog or a
// popover opened over the Settings window takes the first Escape, Settings
// the second. One rule for every overlay, through lib/overlay-stack.ts.

import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gotoSection, launchWith } from './workspace.js'
import { trashBlock } from './trash.js'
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

test('Escape in a dialog over the main window closes the dialog and changes nothing else', async () => {
  const NOTE = 'af000000-0000-4000-a000-000000000001'
  const ws = await launchWith(`${ORG}*** A note to lose\n${drawer(NOTE)}`)
  try {
    const { page } = ws
    await trashBlock(page, NOTE)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    // The caret is in the entry's title, which answers Escape on the page too.
    await entry.locator('.block-editor-input').first().click()
    await entry.getByRole('button', { name: 'Delete for good' }).click()
    await expect(page.locator('.confirm-dialog')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(page.locator('.confirm-dialog')).toHaveCount(0)
    // The same view, the entry still listed, nothing deleted.
    await expect(entry).toHaveCount(1)
    await expect(page.locator('.trash-empty')).toHaveCount(0)
    await expect(page.locator('.settings-pane')).toHaveCount(0)

    // A second Escape reaches the page, which leaves the Trash as it was.
    await page.keyboard.press('Escape')
    await expect(page.locator('.confirm-dialog')).toHaveCount(0)
    await expect(entry).toHaveCount(1)
    const trashFile = () => {
      try {
        return readFileSync(join(ws.dir, '.aleph', 'trash.org'), 'utf8')
      } catch {
        return ''
      }
    }
    await expect.poll(trashFile).toContain(NOTE)
  } finally {
    await ws.close()
  }
})

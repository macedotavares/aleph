// Cmd+1, 2 and 3 open the Calendar, the Notebook and the Graph, the sidebar's order
// (TASKS.md, App & settings), from anywhere, a row being typed in included.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { present } from '@aleph/shared'

test('Cmd+1, 2, 3 open the sidebar sections, even from a row being edited', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const active = page.locator('.sidebar-item--active .sidebar-item-label')
    await expect(active).toHaveText('Notebook')

    await page.keyboard.press('ControlOrMeta+3')
    await expect(active).toHaveText('Graph')
    await expect(page.locator('.graph-view')).toBeVisible()

    await page.keyboard.press('ControlOrMeta+1')
    await expect(active).toHaveText('Calendar')

    // With the caret in a row, the shortcut still switches, and types no digit.
    await page.keyboard.press('ControlOrMeta+2')
    await expect(active).toHaveText('Notebook')
    await page.locator('.outline-item-add-row').first().click()
    const editor = page.locator('.block-editor-input:focus')
    await expect(editor).toHaveCount(1)
    await page.waitForTimeout(400)
    await page.keyboard.type('draft', { delay: 40 })
    await page.keyboard.press('ControlOrMeta+3')
    await expect(active).toHaveText('Graph')
    await page.keyboard.press('ControlOrMeta+1')
    await expect(active).toHaveText('Calendar')
    await expect(page.locator('.block-editor-input', { hasText: /3/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('Cmd+Shift+1 opens Today, where Cmd+1 returns to the day left', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Calendar')
    const day = page.locator('.app-main .section-title')
    // Today's page has its marker beside the date (D109).
    const marker = page.locator('.app-main .section-title-wrapper .today-marker')
    await expect(marker).toBeVisible()
    await page.locator('.calendar-nav-btn', { hasText: 'Previous day' }).click()
    await expect(marker).toHaveCount(0)
    const yesterday = await day.textContent()

    await page.keyboard.press('ControlOrMeta+2')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Notebook')
    await page.keyboard.press('ControlOrMeta+1')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Calendar')
    await expect(day).toHaveText(present(yesterday))

    await page.keyboard.press('ControlOrMeta+2')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Notebook')
    await page.keyboard.press('ControlOrMeta+Shift+Digit1')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Calendar')
    await expect(marker).toBeVisible()
    // On today, the sidebar's "Go to Today" goes, though today's day was
    // made after the app opened (this workspace had none).
    await expect(page.locator('[aria-label="Go to Today"]')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

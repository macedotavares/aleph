// Split view (W3, docs/plans/tabs-and-windows.md): "Open to the side" and a
// Shift+click on a pill open a side pane on the right, a view of its own
// with Back and Forward; inside it, a bullet walks the pane and Cmd+[ steps
// back there; the page on the left stays where it was; × closes the pane.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PROJECT = 'w3000000-0000-4000-a000-000000000001'
const STEP = 'w3000000-0000-4000-a000-000000000002'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(PROJECT)}**** A step
${drawer(STEP)}***** A detail
${drawer('w3000000-0000-4000-a000-000000000003')}*** Notes on [[id:${PROJECT}][Project]]
${drawer('w3000000-0000-4000-a000-000000000004')}`

const side = (page: Page) => page.locator('.side-pane')
const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const text = (scope: ReturnType<Page['locator']>, s: string) =>
  scope.locator('.block-editor-input', { hasText: new RegExp(`^${s}$`) }).first()

test('a row opens to the side; the pane walks on its own; × closes it', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await expect(side(page)).toHaveCount(0)

    await text(main(page), 'Project').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(side(page)).toBeVisible()
    await expect(side(page).locator('.side-pane-title')).toHaveText('Project')
    await expect(text(side(page), 'A step')).toBeVisible()
    // The page stays where it was, beside it.
    await expect(text(main(page), 'Project')).toBeVisible()
    await expect(page.locator('.sidebar-item--active')).toContainText('Home')

    // A bullet in the pane walks the pane.
    await side(page)
      .locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^A step$/ }) })
      .locator('.outline-item-bullet')
      .first()
      .dblclick()
    await expect(side(page).locator('.side-pane-title')).toHaveText('A step')
    await expect(text(side(page), 'A detail')).toBeVisible()
    await expect(main(page).locator('.hoist-title')).toHaveCount(0)

    // Cmd+[ with the caret in the pane steps back there.
    await text(side(page), 'A detail').click()
    await page.keyboard.press('Meta+[')
    await expect(side(page).locator('.side-pane-title')).toHaveText('Project')
    await expect(page.locator('.sidebar-item--active')).toContainText('Home')
    await side(page).getByLabel('Forward in the side pane').click()
    await expect(side(page).locator('.side-pane-title')).toHaveText('A step')

    await side(page).getByLabel('Close the side pane').click()
    await expect(side(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a Shift+click on a pill opens it to the side, and an edit there shows on the left', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    await main(page).locator(`.inline-link[data-link-id="${PROJECT}"]`).first().click({ modifiers: ['Shift'] })
    await expect(side(page).locator('.side-pane-title')).toHaveText('Project')

    await text(side(page), 'A step').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' today')
    await page.waitForTimeout(500)
    // Opened in the page, the row has the pane's edit.
    await main(page).locator(`.inline-link[data-link-id="${PROJECT}"]`).first().click()
    await expect(text(main(page), 'A step today')).toBeVisible()
  } finally {
    await ws.close()
  }
})

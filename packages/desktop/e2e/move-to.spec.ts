// `move to…` in the block menu (O2, [126]): the shared picker over every
// block, with Today and Notebook first, then the blocks edited most recently. Picking one sends the row to
// the end of that block's children, as one undoable step.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { withoutPropertyDrawers } from '../test-support/org-text.js'

const STAMP = '[2026-09-25 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Reading list
*** Dune
*** Ideas
**** Dune sequel
`

// The outline's shape, with every row's property drawer taken out (docs/plans/row-ids-and-times.md).
const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))

function rowOf(page: Page, title: string) {
  return page
    .locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }) })
    .first()
}

async function openMoveTo(page: Page, title: string) {
  await rowOf(page, title).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Move to…' }).click()
  await expect(page.locator('.picker-popover')).toBeVisible()
  // Focus lands a frame or two after the popover is placed.
  await expect(page.locator('.picker-search')).toBeFocused()
}

test('moves a row under a searched block, and undo puts it back', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openMoveTo(page, 'Dune')

    // Empty query: Today (the row is already in the Notebook, so it is not
    // offered), then the blocks edited most recently. Not the row itself.
    await expect(page.locator('.picker-item').first()).toHaveText('Today')
    const recent = page.locator('.picker-item .suggestion-row-title')
    await expect(recent).toContainText(['Reading list'])
    expect(await recent.allTextContents()).not.toContain('Dune')

    // Typing searches; the row itself is not a destination.
    await page.keyboard.type('Read')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Reading list'])
    await page.keyboard.press('Enter')
    await expect(page.locator('.picker-popover')).toHaveCount(0)
    await page.waitForTimeout(1500)
    expect(org(ws.dir)).toMatch(/\*\*\* Reading list\n\*\*\*\* Dune\n\*\*\* Ideas/)

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForTimeout(2000)
    expect(org(ws.dir)).toMatch(/\*\*\* Reading list\n\*\*\* Dune\n\*\*\* Ideas/)
  } finally {
    await ws.close()
  }
})

test('offers no destination inside the row itself, and moves to Today', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openMoveTo(page, 'Ideas')
    await page.keyboard.type('Dune')
    // "Dune sequel" sits under Ideas, so only the top-level Dune is offered.
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Dune'])

    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await expect(page.locator('.picker-item').first()).toHaveText('Today')
    // Nothing inside the row is offered among the recent blocks either.
    expect(await page.locator('.picker-item .suggestion-row-title').allTextContents()).not.toContain('Dune sequel')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1500)
    // Under today's day node (Calendar › year › month › day), with its
    // child still under it.
    expect(org(ws.dir)).toMatch(/\*{5} \d{4}-\d{2}-\d{2} \w+\n\*{6} Ideas\n\*{7} Dune sequel/)
  } finally {
    await ws.close()
  }
})

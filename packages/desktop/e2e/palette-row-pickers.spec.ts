// The row's entries Cmd+K offers that open a picker under the row (backlog
// #1518): Move to…, Bring back on…, Other names… and View…. The pickers
// opened under the element the row's right-click had set, and from the
// palette no right-click had set one, so nothing opened.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'
import { editorOf } from './rows.js'

const READING = 'pp000000-0000-4000-a000-000000000001'
const DUNE = 'pp000000-0000-4000-a000-000000000002'
const IDEAS = 'pp000000-0000-4000-a000-000000000003'
const SEQUEL = 'pp000000-0000-4000-a000-000000000004'

const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Reading list
${drawer(READING)}*** Dune
${drawer(DUNE)}*** Ideas
${drawer(IDEAS)}**** Dune sequel
${drawer(SEQUEL)}`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))

/** Cmd+K over the row being edited, and the entry named `name` run. */
async function runFromPalette(page: Page, id: string, name: string): Promise<void> {
  await editorOf(page, id).click()
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Actions' })
  await expect(palette).toBeVisible()
  await page.keyboard.type(name, { delay: 20 })
  await expect(palette.locator('.global-search-item--selected')).toContainText(name)
  await page.keyboard.press('Enter')
  await expect(palette).toHaveCount(0)
}

/** The picker's top sits under the row it opened from. */
async function underRow(page: Page, id: string, picker: string): Promise<void> {
  const row = await page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first().boundingBox()
  const box = await page.locator(picker).first().boundingBox()
  expect(row).not.toBeNull()
  expect(box).not.toBeNull()
  if (row === null || box === null) return
  expect(box.y).toBeGreaterThanOrEqual(row.y)
}

test('Move to… from Cmd+K opens its picker under the row and moves it', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await runFromPalette(page, DUNE, 'Move to…')
    await expect(page.locator('.picker-popover')).toBeVisible()
    await expect(page.locator('.picker-search')).toBeFocused()
    await underRow(page, DUNE, '.picker-popover')
    await page.keyboard.type('Read')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Reading list'])
    await page.keyboard.press('Enter')
    await expect(page.locator('.picker-popover')).toHaveCount(0)
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Reading list\n\*\*\*\* Dune\n\*\*\* Ideas/)
  } finally {
    await ws.close()
  }
})

test('Bring back on…, Other names… and View… from Cmd+K open under the row', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')

    await runFromPalette(page, DUNE, 'Bring back on…')
    await expect(page.locator('.calendar-date-picker')).toBeVisible()
    await underRow(page, DUNE, '.calendar-date-picker')
    await page.keyboard.press('Escape')
    await expect(page.locator('.calendar-date-picker')).toHaveCount(0)

    await runFromPalette(page, DUNE, 'Other names…')
    await expect(page.locator('.other-names-editor')).toBeVisible()
    await underRow(page, DUNE, '.other-names-editor')
    await page.keyboard.press('Escape')
    await expect(page.locator('.other-names-editor')).toHaveCount(0)

    await runFromPalette(page, IDEAS, 'View…')
    await expect(page.locator('.view-panel')).toBeVisible()
    await underRow(page, IDEAS, '.view-panel')
  } finally {
    await ws.close()
  }
})

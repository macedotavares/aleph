// A page of rows the person writes opens its History by a node page's
// gestures (backlog #2134): its title's menu offers History, and the
// palette's History opens it while no row holds the caret. The Notebook's
// and the Library's own pages had neither, and a day's page and a node's had
// no palette entry with the caret out of their rows. History shows the page
// as it was, a top-level row taken out of it struck through in the version
// that took it out, and Restore of the version before brings the row back.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchOn, type Workspace, workspaceText } from './workspace.js'
import { rowWithText } from './rows.js'
import { drawer } from '../test-support/org-headings.js'

// The app's clock starts on a day of this spec's own, so today's page is the day the source holds (docs/plans/app-clock.md).
const NOW = '2026-03-18T10:00:00'
const launch = launchOn(NOW)

const KETTLE = 'sh000000-0000-4000-a000-000000000001'
const LAMP = 'sh000000-0000-4000-a000-000000000002'
const WATER = 'sh000000-0000-4000-a000-000000000003'
const SHELF = 'sh000000-0000-4000-a000-000000000004'
const OBJECT_TAG = 'sh000000-0000-4000-a000-000000000005'
const BIKE = 'sh000000-0000-4000-a000-000000000006'
const PROJECT = 'sh000000-0000-4000-a000-000000000007'
const PAINT = 'sh000000-0000-4000-a000-000000000008'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Descale the kettle
${drawer(KETTLE)}*** Fix the bike
${drawer(BIKE)}*** Garden project
${drawer(PROJECT)}**** Paint the fence
${drawer(PAINT)}**** Order the seeds
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Desk lamp  :object:
${drawer(LAMP)}*** Oak shelf  :object:
${drawer(SHELF)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** object
${drawer(OBJECT_TAG)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-03 March
***** 2026-03-18 Wednesday
****** Water the ferns
${drawer(WATER)}****** Return the library books
`

const org = (ws: Workspace) => workspaceText(ws.dir)
const palette = (page: Page) => page.getByRole('dialog', { name: 'Actions' })

/** Deletes the row whose whole text is `text`, from its text, and waits for it to go. */
async function deleteRow(page: Page, text: string): Promise<void> {
  await rowWithText(page, text).locator('.block-editor-input').click()
  await page.keyboard.press('ControlOrMeta+Shift+Backspace')
  await expect(rowWithText(page, text)).toHaveCount(0)
}

/** History from the page title's right-click menu. */
async function historyFromTitle(page: Page, title: string): Promise<void> {
  await page.locator(title).first().click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'History' }).click()
}

/** History from the palette, with no row holding the caret. */
async function historyFromPalette(page: Page): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
  })
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette(page)).toBeVisible()
  await page.keyboard.type('History')
  const entry = palette(page).locator('.palette-item', { has: page.locator('.palette-item-name', { hasText: /^History$/ }) })
  await entry.click()
  await expect(palette(page)).toHaveCount(0)
}

/**
 * The removed row struck through in the version that removed it, the newest;
 * Older shows the page before, the row in it; Restore of that version brings
 * the row back today and in the files.
 */
async function restoreBrings(ws: Workspace, text: string, id: string): Promise<void> {
  const { page } = ws
  await expect(page.locator('.history-bar')).toBeVisible()
  await expect(rowWithText(page, text)).toHaveClass(/is-history-removed/)
  await page.locator('.history-bar .btn', { hasText: 'Older' }).click()
  await expect(page.locator('.history-bar .btn', { hasText: 'Close' })).toBeEnabled()
  await expect(rowWithText(page, text)).toBeVisible()
  await expect(rowWithText(page, text)).not.toHaveClass(/is-history-removed/)
  await page.locator('.history-bar .btn', { hasText: 'Restore' }).click()
  await expect(page.locator('.history-bar')).toHaveCount(0)
  await expect(rowWithText(page, text)).toBeVisible()
  await expect(rowWithText(page, text)).not.toHaveClass(/is-history-removed/)
  await expect.poll(() => org(ws), { timeout: 10_000 }).toContain(`:ID: ${id}`)
}

test("the Notebook's title opens its History, a top-level row taken out struck through, and Restore brings it back", async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await deleteRow(page, 'Descale the kettle')
    await historyFromTitle(page, '.section-title')
    // The Notebook's page, as it was: its own title over it.
    await expect(page.locator('.section-title')).toHaveText('Notebook')
    await restoreBrings(ws, 'Descale the kettle', KETTLE)
  } finally {
    await ws.close()
  }
})

test("the Notebook's title menu offers History alone", async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.section-title').click({ button: 'right' })
    await expect(page.locator('.block-context-menu')).toBeVisible()
    expect(await page.locator('.block-context-menu-item').allTextContents()).toEqual(['History'])
  } finally {
    await ws.close()
  }
})

test("the palette's History opens the Notebook's with no row holding the caret", async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await deleteRow(page, 'Fix the bike')
    await historyFromPalette(page)
    await expect(page.locator('.section-title')).toHaveText('Notebook')
    await restoreBrings(ws, 'Fix the bike', BIKE)
  } finally {
    await ws.close()
  }
})

test("the Library's title and the palette open its History, and Restore brings a row back", async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Library')
    await deleteRow(page, 'Desk lamp')
    await historyFromTitle(page, '.section-title')
    await expect(page.locator('.section-title')).toHaveText('Library')
    await restoreBrings(ws, 'Desk lamp', LAMP)

    await deleteRow(page, 'Oak shelf')
    await historyFromPalette(page)
    await expect(page.locator('.section-title')).toHaveText('Library')
    await restoreBrings(ws, 'Oak shelf', SHELF)
  } finally {
    await ws.close()
  }
})

test("a day's title and the palette open its History, and Restore brings a row back", async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    // The Calendar opens on today's page, the day the source holds.
    await gotoSection(page, 'Calendar')
    await expect(rowWithText(page, 'Water the ferns')).toBeVisible()
    await deleteRow(page, 'Water the ferns')
    await historyFromTitle(page, '.section-title')
    await restoreBrings(ws, 'Water the ferns', WATER)

    await deleteRow(page, 'Water the ferns')
    await historyFromPalette(page)
    await restoreBrings(ws, 'Water the ferns', WATER)
  } finally {
    await ws.close()
  }
})

test("the palette's History opens a month's page and a node's page with no row holding the caret", async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Calendar')
    await page.locator('.breadcrumb-bar .crumb', { hasText: 'March' }).first().click()
    await expect(page.locator('.section-title')).toHaveText('March 2026')
    await historyFromPalette(page)
    await expect(page.locator('.history-bar')).toBeVisible()
    await expect(page.locator('.section-title')).toHaveText('March 2026')
    await page.locator('.history-bar .btn', { hasText: 'Close' }).click()
    await expect(page.locator('.history-bar')).toHaveCount(0)

    // A node's page: a row under it taken out, struck through, and back.
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Garden project').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toContainText('Garden project')
    await deleteRow(page, 'Paint the fence')
    await historyFromPalette(page)
    await expect(page.locator('.hoist-title')).toContainText('Garden project')
    await restoreBrings(ws, 'Paint the fence', PAINT)
  } finally {
    await ws.close()
  }
})

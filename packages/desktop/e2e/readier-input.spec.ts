// Readier for input (your answer of 2026-10-08): a printable key typed with
// nothing focused, or with a sidebar button focused, starts a row at the
// page's end and lands in it, with the undo mark's wash; `#`, `@`, `?` act
// in it as typed. Space stays the page's. A page with no + row (a year's)
// offers nothing.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const org = (dir: string) => workspaceText(dir)
const focused = (page: Page) => page.locator('.outline-item-row .block-editor-input:focus')
const rows = (page: Page) => page.locator('.outline-item-row[data-placement-id] .block-editor-input')

/** Leave nothing focused: a click on the page's empty space below the rows. */
async function blurAll(page: Page) {
  await page.mouse.click(1200, 900)
  await page.waitForTimeout(200)
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
}

test('a key with nothing focused starts a row at the end, with the wash; a # opens its menu there', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const before = await rows(page).count()
    await blurAll(page)
    await page.keyboard.type('hello', { delay: 30 })
    await expect(focused(page)).toHaveText('hello')
    await expect(rows(page)).toHaveCount(before + 1)
    await expect(rows(page).last()).toHaveText('hello')
    // The new row took the mark.
    expect(await page.locator('.outline-item-row[data-undo-mark]').count()).toBeGreaterThan(0)
    await page.waitForTimeout(1500)
    expect(org(ws.dir)).toContain('\n*** hello\n')

    // Space with nothing focused starts nothing.
    await blurAll(page)
    await page.keyboard.press('Space')
    await page.waitForTimeout(300)
    await expect(rows(page)).toHaveCount(before + 1)
    await expect(focused(page)).toHaveCount(0)

    // A # starts a row and opens the tag menu in it.
    await page.keyboard.type('#ta', { delay: 30 })
    await expect(focused(page)).toHaveText('#ta')
    await expect(page.locator('.mention-autocomplete-item', { hasText: /^task$/ })).toHaveCount(1)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test('a key typed after clicking Notebook in the sidebar starts a row in the Notebook', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Calendar')
    await page.locator('.sidebar-item-label', { hasText: 'Notebook' }).first().click()
    await page.waitForTimeout(400)
    const before = await rows(page).count()
    await page.keyboard.type('from the sidebar', { delay: 30 })
    await expect(focused(page)).toHaveText('from the sidebar')
    await expect(rows(page)).toHaveCount(before + 1)
  } finally {
    await ws.close()
  }
})

test('a year page offers no row: the key stays the page\'s', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Calendar')
    // Up to the year: the page's path, two crumbs above the day.
    await page.locator('.breadcrumb-bar .crumb', { hasText: /^20\d\d$/ }).first().click()
    await page.waitForTimeout(400)
    await blurAll(page)
    await page.keyboard.type('x', { delay: 30 })
    await page.waitForTimeout(400)
    await expect(focused(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A Portuguese layout types `@` with Option. The + row, the keys held for a
// new row and a key with nothing focused all took a key with Option as no
// typing, so `@` on an empty day's + row did nothing (TASKS.md, CRITICAL,
// 2026-10-11). Option with a key that makes a character is typing.
test('@ typed with Option on an empty day\'s + row opens the mention list in a new row', async () => {
  const ws = await launchWith(`* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-10-06 Tue 09:00]
:END:
** Home
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000008
:CREATED: [2026-10-06 Tue 09:00]
:END:
*** Ana
:PROPERTIES:
:ID: aa000000-0000-4000-a000-0000000000d1
:CREATED: [2026-10-06 Tue 09:00]
:END:
** Calendar
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000003
:CREATED: [2026-10-06 Tue 09:00]
:END:
`)
  const { page } = ws
  const optionAt = async () => {
    await page.keyboard.down('Alt')
    await page.keyboard.press('@')
    await page.keyboard.up('Alt')
  }
  try {
    await gotoSection(page, 'Calendar')
    // The steps of the report: a click on the + row makes a row, Backspace
    // takes it and leaves the caret on the +.
    await page.locator('.outline-item-add-row').first().click()
    await expect(focused(page)).toHaveCount(1)
    await page.keyboard.press('Backspace')
    await expect(page.locator('.outline-item-add-row:focus')).toHaveCount(1)
    await optionAt()
    await expect(focused(page)).toHaveText('@')
    await expect(page.locator('.mention-autocomplete')).toBeVisible()
    await page.keyboard.press('Escape')

    // And with nothing focused.
    await blurAll(page)
    await optionAt()
    await expect(focused(page)).toHaveText('@')
    await expect(page.locator('.mention-autocomplete')).toBeVisible()
  } finally {
    await ws.close()
  }
})

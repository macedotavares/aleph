// Typing in a tag's Fields, pinned before the property picker changes it.
//
// docs/plans/fields-property-picker.md: these cases describe the surface as
// it was on 2026-09-24, before the picker. They must pass on that build and
// after the picker lands — the picker adds a list, and changes nothing a
// user could already do here.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, type Workspace } from './workspace.js'
import type { Page } from 'playwright'

function row(page: Page, text: string) {
  return page
    .locator('.outline-item-row')
    .filter({
      has: page.locator('.block-editor-input, .clone-pill', {
        hasText: new RegExp(`^${text}$`),
      }),
    })
    .first()
}

function focusedRow(page: Page) {
  return page.locator('.outline-item-row:has(.block-editor-input:focus)').first()
}

/** The `task` tag's Fields, hoisted: one bound `status`, and the + row. */
async function openFields(page: Page) {
  await gotoSection(page, 'Tags')
  const crumb = page.locator('.breadcrumb-bar .crumb', { hasText: 'Tags' }).first()
  if (await crumb.count() > 0) {
    await crumb.click()
    await page.waitForTimeout(500)
  }
  await row(page, 'task').locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(400)
  await row(page, 'Fields').locator('.outline-item-bullet').first().dblclick()
  await page.waitForTimeout(700)
}

async function newRow(page: Page) {
  await page.locator('.outline-item-add-row').first().click()
  await page.waitForTimeout(400)
}

async function blur(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.waitForTimeout(1200)
}

function bindingNames(ws: Workspace): string[] {
  const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
  const start = org.indexOf(':KIND: fields')
  const end = org.indexOf('** Properties', start)
  return [...org.slice(start, end).matchAll(/\[\[ref:[^\]]+\]\[([^\]]*)\]\]/g)].map(m => m[1]!)
}

function definitionCount(ws: Workspace): number {
  const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
  return (org.match(/^:TYPE: /gm) ?? []).length
}

test.describe('typing in Fields (characterisation)', () => {
  test('1. a name, left, binds and shows the required word', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('publisher')
      await blur(page)
      await expect(row(page, 'publisher').locator('.binding-required-word')).toHaveText('optional')
      expect(bindingNames(ws)).toEqual(['status', 'publisher'])
    } finally {
      await ws.close()
    }
  })

  test('2. Enter after a name makes the next row, and the first binds', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('publisher')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(1200)
      await expect(focusedRow(page)).toBeVisible()
      await page.keyboard.type('year')
      await blur(page)
      expect(bindingNames(ws)).toEqual(['status', 'publisher', 'year'])
    } finally {
      await ws.close()
    }
  })

  test('3. Tab indents a row in Fields and Shift+Tab brings it back', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('x')
      const x = row(page, 'x')
      const startDepth = await x.evaluate(el => el.getBoundingClientRect().left)
      await page.keyboard.press('Tab')
      await page.waitForTimeout(600)
      // Nested under `status`: the row sits one indent deeper.
      expect(await x.evaluate(el => el.getBoundingClientRect().left)).toBeGreaterThan(startDepth)
      await page.keyboard.press('Shift+Tab')
      await page.waitForTimeout(600)
      // Found by its text, not by focus: Shift+Tab out from under a bound
      // field loses the caret about four times in five, on the build before
      // the picker as well (docs/archive/fixes-and-improvements.md). That is its own bug;
      // this case pins the indentation.
      expect(await x.evaluate(el => el.getBoundingClientRect().left)).toBe(startDepth)
    } finally {
      await ws.close()
    }
  })

  test('4. @-mentioning an existing property binds it and mints nothing', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      const before = definitionCount(ws)
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('@notes')
      await page.waitForTimeout(800)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(400)
      await blur(page)
      expect(bindingNames(ws)).toEqual(['status', 'notes'])
      expect(definitionCount(ws)).toBe(before)
    } finally {
      await ws.close()
    }
  })

  test('5. # opens the tag popup, and Escape closes it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('#ta')
      await page.waitForTimeout(600)
      await expect(page.locator('.mention-autocomplete')).toBeVisible()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      await expect(page.locator('.mention-autocomplete')).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('6. Backspace on an empty row removes it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      const rows = await page.locator('.outline-item-row:not(.outline-item-add-row)').count()
      await newRow(page)
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(700)
      await expect(page.locator('.outline-item-row:not(.outline-item-add-row)')).toHaveCount(rows)
    } finally {
      await ws.close()
    }
  })

  test('7. an empty row left in Fields is trashed', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      const rows = await page.locator('.outline-item-row:not(.outline-item-add-row)').count()
      await newRow(page)
      await blur(page)
      await expect(page.locator('.outline-item-row:not(.outline-item-add-row)')).toHaveCount(rows)
      expect(bindingNames(ws)).toEqual(['status'])
    } finally {
      await ws.close()
    }
  })

  // Undo takes what was added, the field and its row, in one press (the
  // user's answer, 2026-10-05); it used to give back the typed row.
  test('8. undo after a bind takes the field and its row, redo binds again', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('publisher')
      await blur(page)
      await expect(row(page, 'publisher').locator('.binding-required-word')).toBeVisible()
      await page.mouse.click(1200, 900)
      await page.keyboard.press('Meta+z')
      await page.waitForTimeout(900)
      await expect(row(page, 'publisher')).toHaveCount(0)
      await page.keyboard.press('Meta+Shift+z')
      await page.waitForTimeout(900)
      await expect(row(page, 'publisher').locator('.binding-required-word')).toBeVisible()
    } finally {
      await ws.close()
    }
  })

  test('9. Tab under a bound field and Shift+Tab back keep the caret on the row', async () => {
    // Filed 2026-09-26 as losing the caret four times in five: Tab turns the
    // field into a wrapper, Shift+Tab moves the row back out, and the focus
    // did not follow. Not reproduced on 2026-09-27; this keeps it that way.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await row(page, 'status').locator('.pill-widget, .clone-pill').first().click()
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(400)
      await page.keyboard.type('child')
      await page.keyboard.press('Tab')
      await page.waitForTimeout(800)
      await expect(focusedRow(page).locator('.block-editor-input')).toHaveText('child')
      await page.keyboard.press('Shift+Tab')
      await page.waitForTimeout(800)
      await expect(focusedRow(page).locator('.block-editor-input')).toHaveText('child')
      await page.keyboard.type('!')
      await expect(row(page, 'child!')).toBeVisible()
    } finally {
      await ws.close()
    }
  })
})

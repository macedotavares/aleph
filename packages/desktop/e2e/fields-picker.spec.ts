// The property picker on a row in a tag's Fields.
//
// docs/plans/fields-property-picker.md. The fixture's `task` tag binds
// `status`; `notes` exists and is bound to nothing.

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
  await page.waitForTimeout(600)
}

function bindingNames(ws: Workspace): string[] {
  const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
  const start = org.indexOf(':KIND: fields')
  const end = org.indexOf('** Properties', start)
  return [...org.slice(start, end).matchAll(/\[\[ref:[^\]]+\]\[([^\]]*)\]\]/g)].map(m => m[1]!)
}

function definitionCount(ws: Workspace): number {
  return (readFileSync(join(ws.dir, 'workspace.org'), 'utf8').match(/^:TYPE: /gm) ?? []).length
}

const entries = (page: Page) => page.locator('.field-candidate')
const create = (page: Page) => page.locator('.field-candidate-create')

test.describe('the Fields picker', () => {
  test('opens on an empty row, with a bound property greyed', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await expect(entries(page)).toHaveCount(2)
      await expect(entries(page).nth(0)).toContainText('notes')
      await expect(entries(page).nth(1)).toContainText('already a field')
      await expect(entries(page).nth(1)).toBeDisabled()
      await expect(create(page)).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('↓ Enter binds the highlighted property by id, then opens a new row', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      const before = definitionCount(ws)
      await openFields(page)
      await newRow(page)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(1500)
      expect(bindingNames(ws)).toEqual(['status', 'notes'])
      expect(definitionCount(ws)).toBe(before)
      // P2: the caret is on a new, empty row below.
      const focused = page.locator('.outline-item-row:has(.block-editor-input:focus) .block-editor-input')
      await expect(focused).toHaveText('')
    } finally {
      await ws.close()
    }
  })

  test('the row a pick opens shows no list until a key is typed', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await expect(entries(page)).toHaveCount(2)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      const focused = page.locator('.outline-item-row:has(.block-editor-input:focus) .block-editor-input')
      await expect(focused).toHaveText('')
      await page.waitForTimeout(800)
      // Asked for 2026-10-19: no second picker on the row below.
      await expect(entries(page)).toHaveCount(0)
      // Typing brings it back, filtered.
      await page.keyboard.type('n')
      await expect(entries(page).first()).toContainText('notes')
    } finally {
      await ws.close()
    }
  })

  test('↓ pressed straight after typing is not lost to the query in flight', async () => {
    // The highlight used to reset whenever results arrived, so an arrow
    // pressed before the query for the last keystroke returned was undone.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('no')
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(500)
      await expect(page.locator('.field-candidate.mention-autocomplete-item--selected')).toContainText('notes')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(1500)
      expect(bindingNames(ws)).toEqual(['status', 'notes'])
    } finally {
      await ws.close()
    }
  })

  test('a click binds too, and a greyed entry cannot be clicked', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await entries(page).nth(1).dispatchEvent('mousedown')
      await page.waitForTimeout(800)
      expect(bindingNames(ws)).toEqual(['status'])
      await entries(page).nth(0).dispatchEvent('mousedown')
      await page.waitForTimeout(1500)
      expect(bindingNames(ws)).toEqual(['status', 'notes'])
    } finally {
      await ws.close()
    }
  })

  test('Create shows only without an exact match, and opens the new property', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('notes')
      await page.waitForTimeout(500)
      await expect(create(page)).toHaveCount(0)
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await page.keyboard.type('ary')
      await page.waitForTimeout(500)
      await expect(create(page)).toHaveText('+ Create property "notary"')

      const settings = await page.locator('.settings-rows').count()
      await create(page).dispatchEvent('mousedown')
      await page.waitForTimeout(1500)
      expect(bindingNames(ws)).toEqual(['status', 'notary'])
      // A new property's first question is its type.
      await expect(page.locator('.settings-rows')).toHaveCount(settings + 1)
    } finally {
      await ws.close()
    }
  })

  test('Enter before moving into the list still commits the typed name', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('note')
      await page.waitForTimeout(500)
      await page.keyboard.press('Enter')
      await page.waitForTimeout(1500)
      // `note` — the typed name, not the `notes` the list was showing.
      expect(bindingNames(ws)).toEqual(['status', 'note'])
    } finally {
      await ws.close()
    }
  })

  test('an open @ popup hides the list, and Escape closes it keeping the text', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('@no')
      await page.waitForTimeout(600)
      await expect(entries(page)).toHaveCount(0)
      // Escape closes the @ popup, and the list stays down with it.
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      await expect(entries(page)).toHaveCount(0)
      // Typing brings it back.
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await page.keyboard.press('Backspace')
      await page.keyboard.type('no')
      await page.waitForTimeout(500)
      await expect(entries(page).first()).toContainText('notes')
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      await expect(entries(page)).toHaveCount(0)
      const focused = page.locator('.outline-item-row:has(.block-editor-input:focus) .block-editor-input')
      await expect(focused).toHaveText('no')
    } finally {
      await ws.close()
    }
  })

  test('undo after a pick unbinds it', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(1500)
      await expect(row(page, 'notes')).toBeVisible()
      // Clicking away trashes the empty row the pick opened, which is its own
      // step, as it is for any empty row: the first undo brings that row
      // back, the second undoes the pick.
      await page.mouse.click(1200, 900)
      await page.keyboard.press('Meta+z')
      await page.waitForTimeout(900)
      await page.keyboard.press('Meta+z')
      await page.waitForTimeout(3000)
      await expect(row(page, 'notes')).toHaveCount(0)
      expect(bindingNames(ws)).toEqual(['status'])
    } finally {
      await ws.close()
    }
  })

  test('closes when a field beside it is expanded', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await expect(entries(page)).toHaveCount(2)
      // The bullet keeps the caret in the new row, so focus never moves.
      await row(page, 'status').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
      await expect(entries(page)).toHaveCount(0)
      // Typing brings it back.
      await page.keyboard.type('n')
      await expect(entries(page).first()).toContainText('notes')
    } finally {
      await ws.close()
    }
  })
})

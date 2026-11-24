// The property picker on a row in a tag's Fields.
//
// docs/plans/fields-property-picker.md. The fixture's `task` tag binds
// `status`; `notes` exists and is bound to nothing.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, type Workspace, workspaceText } from './workspace.js'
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
  const org = workspaceText(ws.dir)
  const start = org.indexOf(':KIND: fields')
  const end = org.indexOf('** Properties', start)
  return [...org.slice(start, end).matchAll(/\[\[ref:[^\]]+\]\[([^\]]*)\]\]/g)].map(m => m[1]!)
}

function definitionCount(ws: Workspace): number {
  return (workspaceText(ws.dir).match(/^:TYPE: /gm) ?? []).length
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
      await expect(entries(page).nth(1)).toContainText('already given by task')
      await expect(entries(page).nth(1)).toBeDisabled()
      await expect(create(page)).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('↓ Enter binds the highlighted property by id, and the caret rests on + Add field', async () => {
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
      // P2, revised 2026-11-13: no row opens; the caret is on + Add field.
      await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('outline-item-add-row') ?? false)).toBe(true)
      expect(await page.locator('.block-editor-input:text-is("")').count()).toBe(0)
    } finally {
      await ws.close()
    }
  })

  // Your answer of 2026-11-13: after a pick the caret rests on + Add field,
  // which takes typing, so four fields still go type, pick, type, pick, and
  // no empty row is left behind.
  test('two fields go in by the keys alone, type, pick, type, pick, with no empty row left', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await openFields(page)
      await newRow(page)
      await page.keyboard.type('no')
      await expect(entries(page).first()).toContainText('notes')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('outline-item-add-row') ?? false)).toBe(true)
      // No list on the + row; a letter starts the next field with it.
      await expect(entries(page)).toHaveCount(0)
      await page.keyboard.type('priority')
      await expect(page.locator('.block-editor-input:focus')).toHaveText('priority')
      // A pick of Create: a new property by the typed name.
      await expect(create(page)).toHaveCount(1)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(1500)
      await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('outline-item-add-row') ?? false)).toBe(true)
      expect(bindingNames(ws)).toEqual(['status', 'notes', 'priority'])
      expect(await page.locator('.block-editor-input:text-is("")').count()).toBe(0)
      // Escape leaves the + row; Enter on it adds an empty field row.
      await page.keyboard.press('Escape')
      await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('outline-item-add-row') ?? false)).toBe(false)
    } finally {
      await ws.close()
    }
  })

  test('on the Tags page too, a pick rests the caret on its Fields\' + Add field', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    const { page } = ws
    try {
      await gotoSection(page, 'Tags')
      await row(page, 'task').locator('.outline-item-bullet').first().click()
      await page.waitForTimeout(400)
      const add = page.locator('.outline-item-add-row', { hasText: 'Add field' }).first()
      if (!(await add.isVisible())) {
        await row(page, 'Fields').locator('.outline-item-bullet').first().click()
        await page.waitForTimeout(400)
      }
      await add.click()
      await page.waitForTimeout(600)
      await expect(entries(page)).toHaveCount(2)
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await expect.poll(() => page.evaluate(() => (document.activeElement?.classList.contains('outline-item-add-row') ?? false) && (document.activeElement?.textContent ?? '').includes('Add field'))).toBe(true)
      await page.waitForTimeout(1200)
      expect(bindingNames(ws)).toEqual(['status', 'notes'])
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
      // The pick opens no row (2026-11-13): one undo takes the pick back.
      await page.keyboard.press('ControlOrMeta+z')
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

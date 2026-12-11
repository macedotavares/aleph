// Required fields and the apply-tag prompt (Part 1, Stage 6).
//
// docs/plans/required-fields-prompt.md: a tag that leaves a required field
// empty opens the row it was applied on and sends the caret to the field's
// + row. Typing starts the value; Escape hands the caret back to the row.
// A tag whose fields are all optional opens the row onto them, the caret
// staying in its text, and a tag with no fields leaves the row shut (#1521).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, type Workspace, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { propertyTexts } from '../test-support/org-text.js'

const WITH_ROWS = ONE_PROPERTY_ONE_TAG.replace(
  '*** in progress',
  '*** Buy milk\n*** Call mum\n*** in progress',
)
/** `status` required on #task. */
const REQUIRED = WITH_ROWS.replace(
  ':KIND: fields\n:END:',
  `:KIND: fields\n:REQUIRED: status\n:END:`,
)

const org = (ws: Workspace) => workspaceText(ws.dir)

// Tagging by typing leaves the space before the tag in the text for now
// (a separate TASKS.md bug), so a title may end in blanks.
const row = (page: Page, title: string) =>
  page
    .locator('.outline-item-row[data-row-key]', {
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}\\s*$`) }),
    })
    .first()

const text = (page: Page, title: string) => row(page, title).locator('.block-editor-input').first()

/** Where the caret is: a field's + row (and which field), or a row's text. */
async function caret(page: Page): Promise<{ addRowOf: string | null; text: string | null }> {
  return page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null
    if (!a) return { addRowOf: null, text: null }
    if (a.classList.contains('outline-item-add-row')) {
      const key = a.closest('.property-table-row')?.querySelector('.property-table-key')
      const name = key?.querySelector('.clone-pill, .block-editor-input') ?? key
      return { addRowOf: (name?.textContent ?? '').trim(), text: null }
    }
    return { addRowOf: null, text: a.isContentEditable ? a.textContent.trim() : null }
  })
}

/**
 * Put the caret at the end of the focused editor. The keys will not do it
 * here: End scrolls on macOS, and Cmd+→ stops at the end of the visual line.
 */
async function caretToEnd(page: Page) {
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

async function typeTag(page: Page, title: string, query: string) {
  await text(page, title).click()
  await caretToEnd(page)
  await page.keyboard.type(` #${query}`)
  await page.waitForTimeout(600)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1200)
}

const menuItem = (page: Page, label: string) =>
  page.locator('.block-context-menu .block-context-menu-item', { hasText: label })

test.describe('the apply-tag prompt', () => {
  test('a typed tag opens the row, the caret waits in the field, and typing fills it', async () => {
    const ws = await launchWith(REQUIRED)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await typeTag(page, 'Buy milk', 'tas')

      expect(await caret(page)).toEqual({ addRowOf: 'status', text: null })
      await expect(page.locator('.property-field-required-hint')).toHaveCount(1)

      await page.keyboard.type('waiting')
      await page.waitForTimeout(400)
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await page.waitForTimeout(1200)

      await expect(page.locator('.property-field-required-hint')).toHaveCount(0)
      const file = org(ws)
      expect(file).toMatch(/\* Buy milk {2}:task:\n/)
      // The value, in the row's Properties outline (docs/plans/fields-as-rows.md).
      expect(propertyTexts(file, 'status').some(t => t.includes('waiting'))).toBe(true)
    } finally {
      await ws.close()
    }
  })

  test('Escape hands the caret back to the row’s text', async () => {
    const ws = await launchWith(REQUIRED)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await typeTag(page, 'Buy milk', 'tas')
      expect((await caret(page)).addRowOf).toBe('status')

      await page.keyboard.press('Escape')
      await expect.poll(() => caret(page)).toEqual({ addRowOf: null, text: 'Buy milk' })
      // The caret lands at the end of the text.
      const atEnd = await page.evaluate(() => {
        const sel = window.getSelection()
        const a = document.activeElement
        if (!sel || !a || sel.rangeCount === 0) return false
        const range = document.createRange()
        range.selectNodeContents(a)
        range.setStart(sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset)
        return range.toString().trim() === ''
      })
      expect(atEnd).toBe(true)
    } finally {
      await ws.close()
    }
  })

  test('a tag with fields, none required, opens the row onto them and leaves the caret in place', async () => {
    const ws = await launchWith(WITH_ROWS)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await typeTag(page, 'Buy milk', 'tas')
      expect(await caret(page)).toEqual({ addRowOf: null, text: 'Buy milk' })
      // Its one field, empty, shows as the tray's + Status.
      await expect(page.locator('.property-tray', { hasText: 'Status' })).toBeVisible()
      await expect(page.locator('.property-field-required-hint')).toHaveCount(0)
      expect(org(ws)).toMatch(/Buy milk\s+:task:/)
    } finally {
      await ws.close()
    }
  })

  test('a tag with no fields leaves the row shut and the caret in place', async () => {
    const ws = await launchWith(WITH_ROWS)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await typeTag(page, 'Buy milk', 'errand')
      expect(await caret(page)).toEqual({ addRowOf: null, text: 'Buy milk' })
      await expect(page.locator('.block-properties-item')).toHaveCount(0)
      expect(org(ws)).toMatch(/Buy milk\s+:errand:/)
    } finally {
      await ws.close()
    }
  })

  test('Add tag from the menu, picked with the mouse, tags the row and prompts', async () => {
    const ws = await launchWith(REQUIRED)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await row(page, 'Buy milk').click({ button: 'right' })
      await menuItem(page, 'Add tag').click()
      await page.keyboard.type('tas')
      await page.waitForTimeout(600)
      await page.locator('.mention-autocomplete-item', { hasText: /^task$/ }).click()
      await expect.poll(() => org(ws)).toMatch(/Buy milk\s+:task:/)
      expect(await caret(page)).toEqual({ addRowOf: 'status', text: null })
    } finally {
      await ws.close()
    }
  })

  test('a selection opens each row and leaves the caret', async () => {
    const ws = await launchWith(REQUIRED)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await text(page, 'Buy milk').click({ modifiers: ['ControlOrMeta'] })
      await text(page, 'Call mum').click({ modifiers: ['ControlOrMeta'] })
      await row(page, 'Buy milk').click({ button: 'right' })
      await menuItem(page, 'Add tag to 2 blocks').click()
      await page.keyboard.type('tas')
      await page.waitForTimeout(600)
      await page.keyboard.press('Enter')
      await expect.poll(() => org(ws)).toMatch(/Buy milk\s+:task:/)
      expect(org(ws)).toMatch(/Call mum\s+:task:/)
      await expect(page.locator('.property-field-required-hint')).toHaveCount(2)
      expect((await caret(page)).addRowOf).toBeNull()
    } finally {
      await ws.close()
    }
  })

  test('a hoisted title sends the caret to its field, and Escape brings it back', async () => {
    const ws = await launchWith(REQUIRED)
    const { page } = ws
    try {
      await gotoSection(page, 'Library')
      await row(page, 'Buy milk').locator('.outline-item-bullet').first().dblclick()
      await page.waitForTimeout(900)
      const title = page.locator('.hoist-title')
      await expect(title).toHaveText('Buy milk')
      await title.click()
      await caretToEnd(page)
      await page.keyboard.type(' #tas')
      await page.waitForTimeout(600)
      await page.keyboard.press('Enter')
      await expect.poll(() => caret(page)).toEqual({ addRowOf: 'status', text: null })
      await page.keyboard.press('Escape')
      await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('hoist-title'))).toBe(true)
    } finally {
      await ws.close()
    }
  })
})

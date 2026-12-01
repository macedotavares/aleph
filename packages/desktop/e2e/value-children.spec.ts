// A value keeps children (FD5, docs/plans/fields.md): Shift+Enter on a
// value makes its first child, the file holds it under the value's heading,
// and a relaunch reads it back.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { propertyTexts } from '../test-support/org-text.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `vc000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const BOOK = id(1)
const SUMMARY = id(2)
const RESUMO = id(10)
const OTHER = id(3)
const PLAIN = id(7)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Sapiens', BOOK, `:resumo: [[id:${SUMMARY}][How we got here]]\n`) +
  h(4, 'How we got here', SUMMARY, ':KIND: value\n') +
  h(5, 'money', id(4)) +
  h(5, 'religion', id(5)) +
  h(4, 'A note on the cover', id(6)) +
  h(3, 'Other', OTHER, `:resumo: [[id:${PLAIN}][A plain one]]\n`) +
  h(4, 'A plain one', PLAIN, ':KIND: value\n') +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'resumo', RESUMO, ':TYPE: free\n:MULTI: false\n')

const org = (ws: Workspace) => workspaceText(ws.dir)

test("Shift+Enter on a value makes its child, which the file keeps under the value's heading", async () => {
  const ws = await launchWith(SOURCE)
  try {
    let page = ws.page
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${BOOK}"] .outline-item-bullet`).first().click()
    const value = page.locator(`.property-field-values .outline-item-row[data-row-block-id="${SUMMARY}"]`).first()
    await expect(value).toBeVisible()
    // Its children show under it once opened.
    await value.locator('.outline-item-bullet').first().click()
    await expect(page.locator('.property-field-values .block-editor-input', { hasText: /^money$/ })).toBeVisible()

    await value.locator('.block-editor-input').first().click()
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Enter')
    // The new child takes the caret once it is made.
    await expect(page.locator('.block-editor-input:focus')).toHaveText('')
    await page.keyboard.type('nations', { delay: 30 })
    await page.keyboard.press('Escape')
    // Under the value's heading in the book's Properties outline (docs/plans/fields-as-rows.md).
    await expect.poll(() => org(ws)).toMatch(/^(\*+) How we got here\n:PROPERTIES:\n(?:.*\n)*?:END:\n(?:[\s\S]*?\n)?\1\* nations\n/mu)

    page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${BOOK}"] .outline-item-bullet`).first().click()
    const again = page.locator(`.property-field-values .outline-item-row[data-row-block-id="${SUMMARY}"]`).first()
    await expect(again).toBeVisible()
    await expect(page.locator('.property-field-values .block-editor-input', { hasText: /^nations$/ })).toBeAttached()
  } finally {
    await ws.close()
  }
})

test("Tab on a value, a move past its field's ends and Shift+Tab on its first row ring, and move nothing", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${BOOK}"] .outline-item-bullet`).first().click()
    const value = page.locator(`.property-field-values .outline-item-row[data-row-block-id="${SUMMARY}"]`).first()
    await expect(value).toBeVisible()
    const rung = async (row: ReturnType<typeof page.locator>) => {
      await expect(row).toHaveAttribute('data-bell', '')
      await expect(row).not.toHaveAttribute('data-bell', '')
    }
    // Tab on the value (your answer of 2026-10-09: a field's values are a set).
    await value.locator('.block-editor-input').first().click()
    await page.keyboard.press('Tab')
    await rung(value)
    // Cmd+Shift+↑ and ↓ on the field's only value.
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
    await rung(value)
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown')
    await rung(value)
    // Shift+Tab on the value's first row: it stays under the value.
    await value.locator('.outline-item-bullet').first().click()
    const money = page.locator('.property-field-values .outline-item-row', { has: page.locator('.block-editor-input', { hasText: /^money$/ }) }).first()
    await money.locator('.block-editor-input').click()
    await page.keyboard.press('Shift+Tab')
    await rung(money)
    await expect(page.locator('.property-field-values .outline-item-children .block-editor-input', { hasText: /^money$/ })).toBeVisible()
    expect(org(ws)).toMatch(/^(\*+) How we got here\n[\s\S]*?\n\1\* money\n[\s\S]*?\n\1\* religion\n/mu)
    // Deeper, rows indent and outdent as anywhere: religion under money, and back.
    await page.locator('.property-field-values .block-editor-input', { hasText: /^religion$/ }).click()
    await page.keyboard.press('Tab')
    await expect.poll(() => org(ws)).toMatch(/^(\*+) money\n[\s\S]*?\n\1\* religion\n/m)
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => org(ws)).toMatch(/^(\*+) money\n[\s\S]*?\n\1 religion\n/m)
  } finally {
    await ws.close()
  }
})

test("Shift+Tab on a value in the Properties table rings and stays; ← at its start goes to the field's name", async () => {
  // Your answer, 2026-10-13: always the bell, in the Properties table too,
  // where Shift+Tab used to go back to the field's name.
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${OTHER}"] .outline-item-bullet`).first().click()
    const value = page.locator(`.property-table-values .outline-item-row[data-row-block-id="${PLAIN}"]`).first()
    await expect(value).toBeVisible()
    const editor = value.locator('.block-editor-input').first()
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Tab')
    await expect(value).toHaveAttribute('data-bell', '')
    await expect(editor).toBeFocused()
    await expect(value).not.toHaveAttribute('data-bell', '')
    // ← at the very start still walks back along the table row to the name.
    await page.keyboard.press('ControlOrMeta+ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    const name = page.locator('.property-table-row', { has: value }).locator('.property-table-key [data-pill-widget]')
    await expect(name).toBeFocused()
    // The value stands: its line as the file was written, or its node's
    // heading in Other's Properties outline (docs/plans/fields-as-rows.md).
    expect(propertyTexts(org(ws), 'resumo').some(t => t === 'A plain one' || /^\[\[id:[^\]]+\]\[A plain one\]\]$/u.test(t))).toBe(true)
  } finally {
    await ws.close()
  }
})

test('Shift+Enter on a value with no children yet opens the row on its new child', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${OTHER}"] .outline-item-bullet`).first().click()
    const value = page.locator(`.property-field-values .outline-item-row[data-row-block-id="${PLAIN}"]`).first()
    await expect(value).toBeVisible()
    await value.locator('.block-editor-input').first().click()
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Enter')
    // The row opens on the child, which takes the caret.
    const child = page.locator('.property-field-values .outline-item-children .block-editor-input').first()
    await expect(child).toBeVisible()
    await expect(child).toBeFocused()
    await page.keyboard.type('first', { delay: 30 })
    await expect(child).toHaveText('first')
    await page.keyboard.press('Escape')
    await expect.poll(() => org(ws)).toMatch(/^(\*+) A plain one\n:PROPERTIES:\n(?:.*\n)*?:END:\n\1\* first\n/mu)
    expect(org(ws)).not.toContain(':KIND: value')
  } finally {
    await ws.close()
  }
})

test('Cmd+↑ and Cmd+↓ with the caret in a value fold and open its rows', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${BOOK}"] .outline-item-bullet`).first().click()
    const value = page.locator(`.property-field-values .outline-item-row[data-row-block-id="${SUMMARY}"]`).first()
    await value.locator('.block-editor-input').first().click()
    const money = page.locator('.property-field-values .block-editor-input', { hasText: /^money$/ })
    await expect(money).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(money).toBeVisible()
    // The page's rows were left alone.
    await expect(page.locator('.block-editor-input', { hasText: /^Sapiens$/ }).first()).toBeVisible()
    await page.keyboard.press('ControlOrMeta+ArrowUp')
    await expect(money).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('the row under a value opens under the holder, then the value', async () => {
  // A value lives in its field: the path above its row runs through the node
  // that holds it (docs/plans/values-as-places.md).
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.keyboard.press('ControlOrMeta+f')
    await page.locator('.global-search-input').fill('religion')
    const hit = page.locator('.global-search-item', { hasText: 'religion' }).first()
    await expect(hit.locator('.suggestion-row-crumbs')).toHaveText('Notebook › Sapiens › How we got here')
    await hit.click()
    await expect(page.locator('.hoist-title')).toHaveText(['religion'])
    await expect(page.locator('.breadcrumb-bar .crumb')).toHaveText(['Notebook', 'Sapiens', 'How we got here'])
  } finally {
    await ws.close()
  }
})

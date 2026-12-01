// A lone @ opens the @ menu on the nodes edited last, as the other node
// pickers open (Move to…): "+ Create new block" first, then the recent
// nodes, without the row typed in and without the row whose field it is. A
// character after the @ searches as before. The same list opens in a Search
// result field that takes any node, with nothing typed.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, openFieldFromTray } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const NEWER = 'mr000000-0000-4000-a000-000000000001'
const ROW = 'mr000000-0000-4000-a000-000000000002'
const OLDER = 'mr000000-0000-4000-a000-000000000003'
const NOTE = 'mr000000-0000-4000-a000-000000000010'
const REF = 'mr000000-0000-4000-a000-000000000011'

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Kiln schedule', OLDER) +
  h(3, 'Memo row  :memo:', ROW) +
  h(3, 'Glaze notes', NEWER) +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'memo', 'mr000000-0000-4000-a000-000000000020') +
  h(4, 'Fields', 'mr000000-0000-4000-a000-000000000021', ':KIND: fields\n') +
  `***** [[ref:${NOTE}][remark]]\n` +
  `***** [[ref:${REF}][related]]\n` +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'remark', NOTE, ':TYPE: free\n') +
  h(3, 'related', REF, ':TYPE: free\n:MULTI: true\n:VALUES: nodes\n')

/** Zoom into the memo row, and open one of its fields from the tray. */
async function openField(page: Page, name: string) {
  await gotoSection(page, 'Notebook')
  await page.locator(`.outline-item-row[data-row-block-id="${ROW}"] .outline-item-bullet`).first().click()
  await page.waitForTimeout(600)
  await openFieldFromTray(page, name)
}

const items = (page: Page) => page.locator('.mention-autocomplete-item')

test('a lone @ in a row lists the recent nodes, without the row itself', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = page.locator(`.outline-item-row[data-row-block-id="${ROW}"] .block-editor-input`).first()
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @')
    await expect(page.locator('.mention-autocomplete-create')).toHaveText('+ Create new block')
    await expect(items(page).first()).toBeVisible()
    const text = (await items(page).allTextContents()).join('|')
    expect(text).toContain('Glaze notes')
    expect(text).toContain('Kiln schedule')
    expect(text).not.toContain('Memo row')

    // A character after the @ searches as before.
    await page.keyboard.type('gla')
    await expect(items(page)).toHaveCount(1)
    await expect(items(page).first()).toContainText('Glaze notes')
    await page.keyboard.press('Escape')
    await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("a lone @ in a Free field's value lists the recent nodes, without the row whose field it is", async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await openField(page, 'Remark')
    await page.waitForTimeout(500)
    await page.keyboard.type('@')
    await expect(page.locator('.mention-autocomplete-create')).toHaveText('+ Create new block')
    await expect(items(page).first()).toBeVisible()
    const text = (await items(page).allTextContents()).join('|')
    expect(text).toContain('Glaze notes')
    expect(text).not.toContain('Memo row')
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

test('a Nodes field that takes any node lists the recent nodes with nothing typed', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await openField(page, 'Related')
    await page.waitForTimeout(500)
    await page.locator('.property-table-row').filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^related$/ }) }).first().locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(500)
    const list = page.locator('.mention-autocomplete').filter({ hasText: 'Glaze notes' })
    await expect(list.first()).toBeVisible()
    await expect(list.first()).not.toContainText('Memo row')
  } finally {
    await ws.close()
  }
})

/** A fresh row-with-@ run: `keys` after the @, then what the row's links read. */
async function rowLinksAfter(keys: string[]): Promise<string[]> {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = page.locator(`.outline-item-row[data-row-block-id="${ROW}"] .block-editor-input`).first()
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @')
    await expect(items(page).first()).toBeVisible()
    for (const k of keys) await page.keyboard.press(k)
    await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
    return await editor.locator('.inline-link').allTextContents()
  } finally {
    await ws.close()
  }
}

test('@ then Enter makes a new block and links it; @ ↓ Enter links the first recent node', async () => {
  const made = await rowLinksAfter(['Enter'])
  expect(made).toHaveLength(1)
  expect(made[0]).not.toContain('Glaze notes')
  expect(made[0]).not.toContain('Kiln schedule')
  expect(await rowLinksAfter(['ArrowDown', 'Enter'])).toEqual(['Glaze notes'])
})

const relatedValues = (page: Page) =>
  page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^related$/ }) })
    .first()
    .locator('.property-field-values')

async function focusRelated(page: Page) {
  await openField(page, 'Related')
  await page.waitForTimeout(500)
  await page.locator('.property-table-row').filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^related$/ }) }).first().locator('.outline-item-add-row').first().click()
  await page.waitForTimeout(500)
  await expect(page.locator('.mention-autocomplete').filter({ hasText: 'Glaze notes' }).first()).toBeVisible()
}

test('in an empty any-node cell, Enter sets no value; ↓ Enter picks the first recent node', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await focusRelated(page)
    await expect(page.locator('.mention-autocomplete-item--selected, [class*="--selected"]')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
    await expect(relatedValues(page).locator('.clone-pill')).toHaveCount(0)
  } finally {
    await ws.close()
  }
  const ws2 = await launchWith(SOURCE)
  try {
    await focusRelated(ws2.page)
    await ws2.page.keyboard.press('ArrowDown')
    await ws2.page.keyboard.press('Enter')
    await expect(relatedValues(ws2.page).locator('.clone-pill')).toHaveText(['Glaze notes'])
  } finally {
    await ws2.close()
  }
})

test('"@", a name typed at once and Enter never link a recent node', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = page.locator(`.outline-item-row[data-row-block-id="${ROW}"] .block-editor-input`).first()
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' @')
    await expect(items(page).first()).toBeVisible()
    // No wait: the search for the typed name has not answered yet.
    await page.keyboard.type('Zephyr')
    await page.keyboard.press('Enter')
    await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
    await expect(editor.locator('.inline-link')).toHaveText(['Zephyr'])
  } finally {
    await ws.close()
  }
})

test('in an any-node cell, a name typed at once and Enter pick no recent node', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await focusRelated(page)
    await page.keyboard.type('Zephyr')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1000)
    const pills = (await relatedValues(page).locator('.clone-pill').allTextContents()).join('|')
    expect(pills).not.toMatch(/Glaze notes|Kiln schedule|Memo row/)
  } finally {
    await ws.close()
  }
})

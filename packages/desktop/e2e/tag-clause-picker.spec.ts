// A search node's tag clause, its picker (TASKS.md, Search, 2026-10-15):
// the field shows its caret, which the field's own layer painted over in
// every `PickerPopover`; and a tag not made yet is offered last, as
// "Create" and the name, which makes the tag and names it in the clause.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Shelf
${drawer('ab000000-0000-4000-a000-000000000001', ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Dune :book:
${drawer('ab000000-0000-4000-a000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** book
${drawer('ab000000-0000-4000-a000-000000000003')}`

async function openTagPicker(page: Page) {
  await gotoSection(page, 'Library')
  const row = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Shelf$/ }) }).first()
  await row.locator('.outline-item-toggle').first().click()
  await page.locator('.search-setup-actions button', { hasText: 'Tag' }).first().click()
  await page.locator('.search-clause-row').last().getByText('+ tag').click()
  await expect(page.locator('.picker-search')).toBeFocused()
}

/** Whether red, the caret's paint for the test, shows inside the field. */
async function caretPainted(page: Page): Promise<boolean> {
  const area = await page.locator('.picker-search').evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  })
  for (let i = 0; i < 8; i++) {
    const png = await page.screenshot({ clip: area, caret: 'initial', scale: 'css' })
    const found = await page.evaluate(async (b64) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const g = inPage(canvas.getContext('2d'))
      g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, img.width, img.height).data
      for (let k = 0; k < d.length; k += 4) {
        if (inPage(d[k]) > 200 && inPage(d[k + 1]) < 80 && inPage(d[k + 2]) < 80) return true
      }
      return false
    }, png.toString('base64'))
    if (found) return true
    await page.waitForTimeout(100)
  }
  return false
}

test('the tag picker’s field shows the drawn caret', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await page.addStyleTag({ content: '.drawn-caret { background: rgb(255, 0, 0) !important; animation: none !important; opacity: 1 !important; }' })
    await openTagPicker(page)
    await page.keyboard.type('bo')
    expect(await caretPainted(page)).toBe(true)
  } finally {
    await ws.close()
  }
})

test('the tag picker makes a tag it names, last in its list', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await openTagPicker(page)
    await page.keyboard.type('meeting notes')
    await expect(page.locator('.picker-item').last()).toHaveText('Create meeting notes')
    await page.keyboard.press('Enter')
    await expect(page.locator('.search-clause-row').last().locator('.search-clause-chip')).toHaveText(['meeting notes'])
    // The tag is a block under Tags, and the clause names it in the query.
    await expect.poll(() => {
      const text = workspaceText(ws.dir)
      return /^\*\*\* meeting_notes$/mu.test(text) && /:QUERY: .*meeting_notes/u.test(text)
    }, { timeout: 5000 }).toBe(true)
    // The picker stays open with its query, the new tag picked in it; an
    // existing tag offers no Create entry.
    await expect(page.locator('.picker-item', { hasText: 'meeting notes' })).toHaveCount(1)
    await page.locator('.picker-search').fill('book')
    await expect(page.locator('.picker-item')).toHaveText(['book'])
  } finally {
    await ws.close()
  }
})

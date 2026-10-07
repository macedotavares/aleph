// A paste reads as the file will keep it (TASKS.md, found 2026-09-29): a
// line that starts a row keeps no leading spaces, since a heading can't
// start with one in Org, and a blank line makes no row. Since 2026-10-07 a
// line deeper than the first nests under the line above it
// (docs/plans/rows-on-the-clipboard.md).

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import type { ElectronApplication, Page } from 'playwright'

async function pasteIntoNewHomeRow(app: ElectronApplication, page: Page, text: string) {
  await gotoSection(page, 'Home')
  await page.locator('.outline-item-add-row').last().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)
  await page.keyboard.press('Meta+v')
  await page.waitForTimeout(800)
}

const homeRows = (page: Page) =>
  page.locator('.outline-item-row .block-editor-input').evaluateAll(els => els.map(el => (el.textContent ?? '').replace(/​/g, '')))

test('a pasted indented line starts its row with its first word, and keeps it after a reopen', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    await pasteIntoNewHomeRow(ws.app, ws.page, '    indented line')
    expect(await homeRows(ws.page)).toContain('indented line')
    await ws.page.locator('.section-title').first().click()
    await ws.page.waitForTimeout(1500)
    const page = await ws.reopen()
    await gotoSection(page, 'Home')
    expect(await homeRows(page)).toContain('indented line')
  } finally {
    await ws.close()
  }
})

test('a pasted block of lines makes a row of each line, nested by its indentation, and none of a blank one', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    await pasteIntoNewHomeRow(ws.app, ws.page, 'one\n\n  two\n   \n\tthree\n')
    expect(await homeRows(ws.page)).toEqual(['one', 'two', 'three'])
    await ws.page.locator('.section-title').first().click()
    await ws.page.waitForTimeout(1500)
    const nested = '*** one\n**** two\n***** three\n'
    expect(withoutPropertyDrawers(readFileSync(join(ws.dir, 'workspace.org'), 'utf8'))).toContain(nested)
    // A rebuilt index starts every row closed: the file keeps the nesting.
    const page = await ws.reopen()
    await gotoSection(page, 'Home')
    expect(await homeRows(page)).toContain('one')
    expect(withoutPropertyDrawers(readFileSync(join(ws.dir, 'workspace.org'), 'utf8'))).toContain(nested)
  } finally {
    await ws.close()
  }
})

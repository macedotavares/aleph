// What typing a tag writes to the org file.
//
// Two bugs, fixed 2026-09-27: the space before a typed `#tag` stayed in the
// text (`*** Ana Soares   :pessoa:`), and a new tag joined its words with `-`,
// which Org, Emacs and uniorg read as part of the heading's title.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, type Workspace, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const ORG = ONE_PROPERTY_ONE_TAG.replace('*** in progress', '*** Buy milk\n*** Call mum\n*** in progress')

const org = (ws: Workspace) => workspaceText(ws.dir)
const heading = (ws: Workspace, title: string) =>
  org(ws).split('\n').find(l => l.startsWith('*') && l.includes(title))

const text = (page: Page, title: string) =>
  page.locator('.block-editor-input', { hasText: new RegExp(`^${title}\\s*$`) }).first()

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

test('a tag typed at the end of a row takes its space with it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await typeTag(page, 'Buy milk', 'tas')
    await expect.poll(() => heading(ws, 'Buy milk')).toBe('*** Buy milk  :task:')
    await expect(text(page, 'Buy milk')).toHaveText('Buy milk')
  } finally {
    await ws.close()
  }
})

test('a new tag joins its words with `_`', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await typeTag(page, 'Call mum', 'nova-etiqueta')
    await expect.poll(() => heading(ws, 'Call mum')).toBe('*** Call mum  :nova_etiqueta:')
    expect(org(ws)).not.toContain('nova-etiqueta')
  } finally {
    await ws.close()
  }
})

test('a hoisted title takes the space too', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const row = page.locator('.outline-item-row').filter({ has: text(page, 'Buy milk') }).first()
    await row.locator('.outline-item-bullet').first().dblclick()
    await page.waitForTimeout(900)
    const title = page.locator('.hoist-title')
    await title.click()
    await caretToEnd(page)
    await page.keyboard.type(' #tas')
    await page.waitForTimeout(600)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1200)
    await expect.poll(() => heading(ws, 'Buy milk')).toBe('*** Buy milk  :task:')
  } finally {
    await ws.close()
  }
})

test('a tag reads with spaces everywhere, and the file keeps `_`', async () => {
  // 2026-09-27: the UI shows a space wherever the name holds an `_`.
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await typeTag(page, 'Call mum', 'nova-etiqueta')
    await expect.poll(() => heading(ws, 'Call mum')).toBe('*** Call mum  :nova_etiqueta:')
    await expect(page.locator('.block-tag-name', { hasText: 'nova etiqueta' })).toBeVisible()

    // The Tags outline, and the tag's own page.
    await gotoSection(page, 'Tags')
    const tagRow = page.locator('.block-editor-input', { hasText: /^nova etiqueta$/ })
    await expect(tagRow).toBeVisible()
    await page.locator('.outline-item-row').filter({ has: tagRow }).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('nova etiqueta')
  } finally {
    await ws.close()
  }
})

test('renaming a tag from its page title renames it on its nodes', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await typeTag(page, 'Call mum', 'nova-etiqueta')
    await expect.poll(() => heading(ws, 'Call mum')).toBe('*** Call mum  :nova_etiqueta:')
    await gotoSection(page, 'Tags')
    const tagRow = page.locator('.block-editor-input', { hasText: /^nova etiqueta$/ })
    await page.locator('.outline-item-row').filter({ has: tagRow }).locator('.outline-item-bullet').first().dblclick()
    const title = page.locator('.hoist-title')
    await title.click()
    await caretToEnd(page)
    await page.keyboard.type(' dois')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await expect.poll(() => heading(ws, 'Call mum')).toBe('*** Call mum  :nova_etiqueta_dois:')
    await expect(title).toHaveText('nova etiqueta dois')
  } finally {
    await ws.close()
  }
})

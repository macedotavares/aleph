// Shift+Enter and Cmd+Enter on a resting clone pill do what they do on a
// row: a first child, and the checkbox (TASKS.md, filed 2026-09-29). They
// fell to the plain Enter and made a sibling.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { CLONE_ROW, gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'

// The first António pill on Home, at rest and selected.
async function selectPill(page: Page) {
  await gotoSection(page, 'Notebook')
  const pill = page.locator('.pill-widget').first()
  await expect(pill).toBeVisible()
  await pill.locator('.clone-pill').click()
  await expect(pill).toBeFocused()
  return pill
}

const rowsOnHome = (page: Page) => page.locator('.outline-item-row[data-row-key]').count()

test('Shift+Enter on a pill makes its first child, and no sibling', async () => {
  const ws = await launchWith(CLONE_ROW)
  try {
    const { page } = ws
    const pill = await selectPill(page)
    // The row keeps its key as the place becomes a wrapper (the clone rule:
    // a child typed under a clone stays local), so find it by the key.
    const key = await page.locator('.outline-item-row[data-row-key]').filter({ has: pill }).first().getAttribute('data-row-key')
    const item = page.locator('.outline-item').filter({ has: page.locator(`.outline-item-row[data-row-key="${String(key)}"]`) }).first()
    const before = await rowsOnHome(page)
    await page.keyboard.press('Shift+Enter')
    // One new row, inside the pill's item, holding the caret.
    await expect.poll(() => rowsOnHome(page)).toBe(before + 1)
    await expect(item.locator('.outline-item-children .block-editor-input:focus')).toHaveCount(1)
    await expect(item.locator('.outline-item-children .block-editor-input:focus')).toHaveText('')
  } finally {
    await ws.close()
  }
})

test('Cmd+Enter on a pill gives the row its checkbox, and no new row', async () => {
  const ws = await launchWith(CLONE_ROW)
  try {
    const { page } = ws
    const pill = await selectPill(page)
    const row = page.locator('.outline-item-row').filter({ has: pill }).first()
    const before = await rowsOnHome(page)
    await expect(row.locator('.task-checkbox')).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(row.locator('.task-checkbox')).toHaveCount(1)
    await page.waitForTimeout(300)
    expect(await rowsOnHome(page)).toBe(before)
  } finally {
    await ws.close()
  }
})

// Keys typed at once after Shift+Enter land in the new child, not beside
// the pill (TASKS.md, Outliner, 2026-10-18): the child's row mounts a few
// frames after the key, and the keys typed meanwhile wait for it.
test('keys typed at once after Shift+Enter on a pill land in its new child', async () => {
  const ws = await launchWith(CLONE_ROW)
  try {
    const { page } = ws
    const pill = await selectPill(page)
    const key = await page.locator('.outline-item-row[data-row-key]').filter({ has: pill }).first().getAttribute('data-row-key')
    const item = page.locator('.outline-item').filter({ has: page.locator(`.outline-item-row[data-row-key="${String(key)}"]`) }).first()
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type('typed at once')
    await expect(item.locator('.outline-item-children .block-editor-input:focus')).toHaveText('typed at once')
    // No text came beside the pill: the row holds its link alone (the
    // clone's row is a wrapper now, the clone rule's).
    await expect(item.locator(':scope > .outline-item-row')).not.toContainText('typed at once')
  } finally {
    await ws.close()
  }
})

// A space typed first beside a pill is the space the first letter brings
// anyway (TASKS.md, Outliner, 2026-10-18): it went in with it and both
// were lost, the text glued to the link.
test('a space typed first beside a pill keeps one space between the link and the text', async () => {
  const ws = await launchWith(CLONE_ROW)
  try {
    const { page } = ws
    const pill = await selectPill(page)
    const box = present(await pill.locator('.clone-pill').boundingBox())
    await page.mouse.click(box.x + box.width + 30, box.y + box.height / 2)
    await expect(pill).toHaveAttribute('data-slot', 'caretRight')
    await page.keyboard.type(' still here')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/\]\] still here\n/)
  } finally {
    await ws.close()
  }
})

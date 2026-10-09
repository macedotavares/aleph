// The Trash (TV1, docs/plans/trash-view.md): a trashed row listed with where
// it was, restored to its place with one undo step; after a relaunch, read
// back from history; deleted for good, and the trash emptied.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const NOTE = 'tw000000-0000-4000-a000-000000000001'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note to lose
${drawer(NOTE)}**** a row under it
${drawer('tw000000-0000-4000-a000-000000000002')}*** The next one
${drawer('tw000000-0000-4000-a000-000000000003')}`

const readOrg = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')

async function trashTheNote(ws: Workspace): Promise<void> {
  const { page } = ws
  await gotoSection(page, 'Home')
  await page.locator('.block-editor-input', { hasText: /^A note to lose$/ }).click()
  await page.keyboard.press('Meta+Shift+Backspace')
  await expect.poll(() => readOrg(ws)).not.toContain(NOTE)
}

test('a trashed row is listed where it was, and Restore puts it back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await trashTheNote(ws)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await expect(entry.locator('.trash-entry-text')).toHaveText('A note to lose')
    await expect(entry.locator('.trash-entry-when')).toContainText('1 row under it')
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('.trash-empty')).toBeVisible()
    await expect.poll(() => readOrg(ws)).toContain(NOTE)
    expect(readOrg(ws).indexOf(NOTE)).toBeLessThan(readOrg(ws).indexOf('The next one'))
    // One undo puts it back in the trash.
    await page.keyboard.press('Meta+z')
    await expect.poll(() => readOrg(ws)).not.toContain(NOTE)
  } finally {
    await ws.close()
  }
})

test('after a relaunch the trash reads it back from history; Delete for good and Empty', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await trashTheNote(ws)
    const page = await ws.relaunch()
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry.locator('.trash-entry-text')).toHaveText('A note to lose')
    await entry.getByRole('button', { name: 'Delete for good' }).click()
    await page.getByRole('button', { name: 'Delete for good' }).last().click()
    await expect(page.locator('.trash-empty')).toBeVisible()
  } finally {
    await ws.close()
  }
})

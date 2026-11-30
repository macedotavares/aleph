// A property deleted for good, then a reopen from the files with the shared
// record kept (docs/plans/blocks-gone-for-good.md, step 2). The reopen wipes
// the index and the record's copy beside it, so the open joins the record
// from the base and the logs, into an index loaded from the files. The record
// still named the property's row after its block, and the open stopped at the
// foreign key: no window (2026-11-30). It now leaves out of the index what
// names a block or a field the files don't hold.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, IDS, launchWith, ONE_PROPERTY_ONE_TAG, type Workspace, workspaceText } from './workspace.js'

/** The row the fixture gives a `status` value. */
const WRITE = 'aa000000-0000-4000-a000-000100000001'
/** The value's node. */
const IN_PROGRESS = 'aa000000-0000-4000-a000-000100000009'

async function trash(page: Page, blockId: string): Promise<void> {
  await page.evaluate(
    (target) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId: target }),
    blockId,
  )
}

/** The Trash's one entry deleted for good, through the button and the question. */
async function deleteTheEntryForGood(page: Page): Promise<void> {
  await gotoSection(page, 'Trash')
  const entry = page.locator('.trash-entry')
  await expect(entry).toHaveCount(1)
  await entry.getByRole('button', { name: 'Delete for good' }).click()
  await page.locator('.confirm-dialog').getByRole('button', { name: 'Delete for good' }).click()
  await expect(page.locator('.trash-empty')).toBeVisible()
}

/**
 * How the jobs process opened the index at the last launch: a reopen builds
 * it there from the files (`last-open.json`'s `job`), and the session then
 * opens it as kept.
 */
function jobOpen(ws: Workspace): string | null {
  const root = join(ws.dir, 'userdata', 'workspaces')
  if (!existsSync(root)) return null
  for (const key of readdirSync(root)) {
    const file = join(root, key, 'last-open.json')
    if (existsSync(file)) return (JSON.parse(readFileSync(file, 'utf8')) as { job?: { path: string } }).job?.path ?? null
  }
  return null
}

/** A row of the Properties section, by its name. */
const propertyRow = (page: Page, name: string) =>
  page.locator('.outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^${name}$`) }) })

test('a plain property deleted for good, then a reopen from the files with the shared record kept', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    let page = ws.page
    await trash(page, IDS.NOTES)
    await expect.poll(() => workspaceText(ws.dir)).not.toContain(`:ID: ${IDS.NOTES}`)
    await deleteTheEntryForGood(page)

    page = await ws.reopen()
    await gotoSection(page, 'Properties')
    await expect(propertyRow(page, 'status').first()).toBeVisible()
    await expect(propertyRow(page, 'notes')).toHaveCount(0)
    expect(jobOpen(ws)).toBe('rebuilt')
  } finally {
    await ws.close()
  }
})

test("a property a tag binds, with a row's value, deleted for good, then a reopen", async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    let page = ws.page
    await trash(page, IDS.STATUS)
    await expect.poll(() => workspaceText(ws.dir)).not.toContain(`:ID: ${IDS.STATUS}`)
    await deleteTheEntryForGood(page)

    page = await ws.reopen()
    // The row keeps its value, as a field of its own by the same name.
    await gotoSection(page, 'Library')
    const row = page.locator(`.outline-item-row[data-row-block-id="${WRITE}"]`).first()
    await expect(row).toBeVisible()
    if ((await page.locator('.property-field-values').count()) === 0) await row.locator('.outline-item-bullet').first().click()
    await expect(page.locator('.property-field-values', { hasText: /^in progress$/ })).toHaveCount(1)
    expect(workspaceText(ws.dir)).toContain(`:ID: ${IN_PROGRESS}`)
  } finally {
    await ws.close()
  }
})

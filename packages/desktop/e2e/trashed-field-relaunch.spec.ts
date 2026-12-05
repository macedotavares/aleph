// A field in the Trash across a relaunch (backlog #1366): the kept index stands, and the field stays off the row that
// holds its value until Restore brings it back with the value. Until then the relaunch rebuilt the index and the row
// showed the field again, keyed by its slug.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, IDS, launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'

/** The row the fixture gives a `status` value. */
const WRITE = 'aa000000-0000-4000-a000-000100000001'

async function trash(page: Page, blockId: string): Promise<void> {
  await page.evaluate(
    (target) => (window as Window & { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId: target }),
    blockId,
  )
}

/** The row's own page, where its fields show. */
async function openWrite(page: Page): Promise<void> {
  await gotoSection(page, 'Library')
  const row = page.locator(`.outline-item-row[data-row-block-id="${WRITE}"]`).first()
  await expect(row).toBeVisible()
  await row.locator('.outline-item-bullet').first().click()
  await expect(page.locator('.block-editor-input', { hasText: /^Write the thing$/ }).first()).toBeVisible()
}

const inProgress = (page: Page) => page.locator('.property-field-values', { hasText: /^in progress$/ })

test('a field in the Trash stays off its row across a relaunch, and Restore brings it back with its value', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    await trash(ws.page, IDS.STATUS)
    await expect.poll(() => workspaceText(ws.dir)).not.toContain(`:ID: ${IDS.STATUS}`)
    const page = await ws.relaunch()
    await openWrite(page)
    expect(ws.lastOpen()).toBe('kept')
    await expect(inProgress(page)).toHaveCount(0)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('.trash-empty')).toBeVisible()
    await openWrite(page)
    await expect(inProgress(page)).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

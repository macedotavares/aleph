// The Trash, as the specs reach it: a block trashed by the main process's
// own call, the way a gesture's last step makes it, and the Trash's one
// entry deleted for good through its button and its question.

import { expect, type Page } from '@playwright/test'
import { gotoSection } from './workspace.js'

/** Trashes `blockId` through `trash_block`, and waits for the call to answer. */
export async function trashBlock(page: Page, blockId: string): Promise<void> {
  await page.evaluate(
    (id) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId: id }),
    blockId,
  )
}

/** The Trash's one entry deleted for good, through the button and the question. */
export async function deleteTheEntryForGood(page: Page): Promise<void> {
  await gotoSection(page, 'Trash')
  const entry = page.locator('.trash-entry')
  await expect(entry).toHaveCount(1)
  await entry.getByRole('button', { name: 'Delete for good' }).click()
  await page.locator('.confirm-dialog').getByRole('button', { name: 'Delete for good' }).click()
  await expect(page.locator('.trash-empty')).toBeVisible()
}

// Deleting a tag, end to end — decision #9 of the tag & property program.
//
// The assertion that matters is the RELOAD. Before this stage, deleting a tag
// row trashed the heading and left `block_tags` untouched, so the loader's
// pass 4 called `findOrCreateTagBlock` and the tag came back on the next
// sync. Everything on screen looked right; it just did not last. So a test
// that only checks the row disappears would have passed against the bug.

import { expect, test } from '@playwright/test'
import { launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'
import type { Page } from 'playwright'

async function gotoSection(page: Page, label: string) {
  await page.locator('.sidebar-item-label', { hasText: label }).first().click()
  await page.waitForTimeout(400)
}

function row(page: Page, text: string) {
  return page
    .locator('.outline-item-row')
    .filter({
      has: page.locator('.block-editor-input, .clone-pill', {
        hasText: new RegExp(`^${text}$`),
      }),
    })
    .first()
}

/** Right-click the tag's row and choose Delete. */
async function askToDelete(page: Page, tag: string) {
  await row(page, tag).click({ button: 'right' })
  await page.waitForTimeout(400)
  await page.locator('.block-context-menu').getByText('Delete', { exact: false }).first().click()
  await page.waitForTimeout(600)
}

test.describe('deleting a tag', () => {
  test('warns with the count, strips the tag, and it stays gone after a reload', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    try {
      let page = ws.page

      // The fixture's `Write the thing` carries #task.
      await gotoSection(page, 'Library')
      await expect(row(page, 'Write the thing')).toBeVisible()
      await expect(page.locator('.block-tag-name', { hasText: 'task' }).first()).toBeVisible()

      await gotoSection(page, 'Tags')
      await askToDelete(page, 'task')

      // It asks first, and names what it is about to touch.
      const dialog = page.locator('.confirm-dialog')
      await expect(dialog).toBeVisible()
      await expect(dialog).toContainText('Delete #task?')
      await expect(dialog).toContainText('1 block')
      await expect(dialog).toContainText('Property values are kept')

      await dialog.getByRole('button', { name: 'Delete tag' }).click()
      await page.waitForTimeout(900)

      // Gone from the Tags page…
      await expect(row(page, 'task')).toHaveCount(0)
      // …and off the block that carried it.
      await gotoSection(page, 'Library')
      await expect(page.locator('.block-tag-name', { hasText: 'task' })).toHaveCount(0)

      // The half that was broken: a reload rebuilds SQLite from the org file.
      page = await ws.reopen()
      await gotoSection(page, 'Tags')
      await expect(row(page, 'task')).toHaveCount(0)
      await gotoSection(page, 'Library')
      await expect(page.locator('.block-tag-name', { hasText: 'task' })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })

  test('cancelling changes nothing', async () => {
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    try {
      const { page } = ws
      await gotoSection(page, 'Tags')
      await askToDelete(page, 'task')
      await page.locator('.confirm-dialog').getByRole('button', { name: 'Cancel' }).click()
      await page.waitForTimeout(500)
      await expect(page.locator('.confirm-dialog')).toHaveCount(0)
      await expect(row(page, 'task')).toBeVisible()
      await gotoSection(page, 'Library')
      await expect(page.locator('.block-tag-name', { hasText: 'task' }).first()).toBeVisible()
    } finally {
      await ws.close()
    }
  })

  test('undo puts the tag back on the block it was on', async () => {
    // Decision #11: undo covers everything this program touches. A tag delete
    // needs no new Command kind — it is a batch of removeTagProperty,
    // removeTag and trashBlock, each of which the store already inverts.
    const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
    try {
      const { page } = ws
      await gotoSection(page, 'Tags')
      await askToDelete(page, 'task')
      await page.locator('.confirm-dialog').getByRole('button', { name: 'Delete tag' }).click()
      await page.waitForTimeout(900)
      await expect(row(page, 'task')).toHaveCount(0)

      await page.keyboard.press('Meta+z')
      await page.waitForTimeout(1200)

      await expect(row(page, 'task')).toBeVisible()
      await gotoSection(page, 'Library')
      await expect(page.locator('.block-tag-name', { hasText: 'task' }).first()).toBeVisible()
    } finally {
      await ws.close()
    }
  })
})

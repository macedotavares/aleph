// Deleting a tag, end to end — decision #9 of the tag & property program.
//
// The assertion that matters is the RELOAD. Before this stage, deleting a tag
// row trashed the heading and left `block_tags` untouched, so the loader's
// pass 4 called `findOrCreateTagBlock` and the tag came back on the next
// sync. Everything on screen looked right; it just did not last. So a test
// that only checks the row disappears would have passed against the bug.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG, workspaceText } from './workspace.js'
import { centreBelow, elementInk } from './ink.js'
import type { Page } from 'playwright'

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
      await expect(dialog).toContainText('Delete task?')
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

// Replace with another tag (docs/plans/tag-deletion.md): the delete's
// dialog offers it; a pick merges the tag into the other, one write and one
// undo step.
test('Replace with… merges the tag into another, and one undo brings it back', async () => {
  const STAMP = '[2026-10-19 Mon 09:00]'
  const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Album one  :album:
${drawer('rt000000-0000-4000-a000-000000000001')}*** Album two  :album:disco:
${drawer('rt000000-0000-4000-a000-000000000002')}*** Records
${drawer('rt000000-0000-4000-a000-000000000003', ':KIND: search\n:QUERY: {"filter":{"kind":"tag","op":"has-any","tags":["album"]}}\n')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** album
${drawer('rt000000-0000-4000-a000-000000000011', ':COLOR: red\n')}*** disco
${drawer('rt000000-0000-4000-a000-000000000012', ':COLOR: blue\n')}`)
  const { readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const org = () => workspaceText(ws.dir)
  try {
    const page = ws.page
    await gotoSection(page, 'Tags')
    await askToDelete(page, 'album')
    const dialog = page.locator('.confirm-dialog')
    await expect(dialog).toContainText('Delete album?')
    await dialog.getByRole('button', { name: 'Replace with…' }).click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('disco')
    await page.locator('.picker-item', { hasText: /^disco$/ }).first().click()
    await expect(dialog).toContainText('Replace album with disco?')
    await expect(dialog).toContainText('2 blocks take disco')
    await expect(dialog).toContainText('1 search node filters on disco now')
    await dialog.getByRole('button', { name: 'Replace with disco' }).click()

    await expect.poll(org).not.toMatch(/:album:/)
    expect(org()).toMatch(/\*\*\* Album one {2}:disco:\n/)
    expect(org()).toMatch(/\*\*\* Album two {2}:disco:\n/)
    expect(org()).toContain('"tags":["disco"]')
    expect(org()).not.toMatch(/\n\*\*\* album\n/)

    // One undo: the tag, its carriers and the search back as they were.
    await page.keyboard.press('Meta+z')
    await expect.poll(org).toMatch(/\*\*\* Album one {2}:album:\n/)
    expect(org()).toMatch(/\*\*\* Album two {2}:album:disco:\n/)
    expect(org()).toContain('"tags":["album"]')
    expect(org()).toMatch(/\n\*\*\* album\n/)
  } finally {
    await ws.close()
  }
})

// Replace with another tag rewrites the rows whose text links to the old tag
// in the main process. A row open in its editor in the side pane, while the
// main view's Tags page replaces the tag, shows the new tag's link, and
// typing there keeps it.
test('Replace with… shows the new link in an editor open in the side pane, and typing there keeps it', async () => {
  const STAMP = '[2026-10-19 Mon 09:00]'
  const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
  const ALBUM = 'rt000000-0000-4000-a000-000000000011'
  const DISCO = 'rt000000-0000-4000-a000-000000000012'
  const SEEING = 'rt000000-0000-4000-a000-000000000021'
  const ws = await launchWith(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Notes
${drawer('rt000000-0000-4000-a000-000000000020')}**** see [[id:${ALBUM}][album]] here
${drawer(SEEING)}*** Album one  :album:
${drawer('rt000000-0000-4000-a000-000000000001')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** album
${drawer(ALBUM, ':COLOR: red\n')}*** disco
${drawer(DISCO, ':COLOR: blue\n')}`)
  const org = () => workspaceText(ws.dir)
  const page = ws.page
  try {
    const main = page.locator('.app-main:not(.app-main--side)')
    const side = page.locator('.side-pane')

    // Notes, open to the side, with the linking row's caret at its end.
    await gotoSection(page, 'Home')
    await main.locator('.block-editor-input', { hasText: /^Notes$/ }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect(side.locator('.hoist-title').last()).toHaveText('Notes')
    const editor = side.locator(`.block-editor-input[data-block-id="${SEEING}"]`)
    await editor.click()
    await page.keyboard.press('End')
    await expect(editor).toBeFocused()
    await expect(editor.locator('.inline-link')).toHaveCount(1)
    await expect(editor).toContainText('album')

    // The main view's Tags page replaces album with disco. Opened by the
    // sidebar alone: gotoSection walks a hoisted page up by its crumb, and
    // the side pane's Notes is one.
    const tags = page.locator('.sidebar-folded .sidebar-item-label', { hasText: 'Tags' })
    if ((await tags.count()) === 0) await page.locator('.sidebar-fold-toggle').click()
    await tags.first().click()
    await main.locator('.outline-item-row', { has: page.locator('.block-editor-input, .clone-pill', { hasText: /^album$/ }) })
      .first().click({ button: 'right' })
    await page.waitForTimeout(400)
    await page.locator('.block-context-menu').getByText('Delete', { exact: false }).first().click()
    const dialog = page.locator('.confirm-dialog')
    await dialog.getByRole('button', { name: 'Replace with…' }).click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('disco')
    await page.locator('.picker-item', { hasText: /^disco$/ }).first().click()
    await dialog.getByRole('button', { name: 'Replace with disco' }).click()
    await expect.poll(org).toContain(`see [[id:${DISCO}][disco]] here`)

    // The open editor shows the new tag's link.
    await expect(editor.locator('.inline-link')).toHaveCount(1)
    await expect(editor).toContainText('disco')
    await expect(editor).not.toContainText('album')

    // Typing in it writes the new link on.
    await editor.click()
    await page.keyboard.press('End')
    await page.keyboard.type('!')
    await page.keyboard.press('Escape')
    await expect.poll(org).toContain(`see [[id:${DISCO}][disco]] here!`)
    expect(org()).not.toContain(`[[id:${ALBUM}]`)
  } finally {
    await ws.close()
  }
})

// A field no tag gives any more keeps its value, the trash icon after its
// name, centred on the row's line with the field's bullet, and its bullet and
// name in the column of the other fields' (your note of 2026-10-28: the icon
// stood 4.75px above the bullet, before it, and pushed the name 21px right;
// your answer the same day: after the name). Read from the pixels.
test("a deleted tag's field is marked after its name, on its line, its name in the fields' column", async () => {
  // A second field, given by no tag, for the column.
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG.replace(':status: [[id:', ':notes: true\n:status: [[id:'))
  const { page } = ws
  try {
    await gotoSection(page, 'Tags')
    await askToDelete(page, 'task')
    await page.locator('.confirm-dialog').getByRole('button', { name: 'Delete tag' }).click()
    await page.waitForTimeout(900)
    await gotoSection(page, 'Library')
    await row(page, 'Write the thing').locator('.outline-item-bullet').first().dblclick()
    const marked = page.locator('.property-table-row', { has: page.locator('.property-table-key-trashed') })
    const other = page.locator('.property-table-row', { hasNot: page.locator('.property-table-key-trashed') }).first()
    await expect(marked).toHaveCount(1)
    await page.waitForTimeout(400)
    const bullet = await elementInk(page, marked.locator('.property-table-key .outline-item-bullet').first(), 1)
    const icon = await elementInk(page, marked.locator('.property-table-key-trashed'), 1)
    const name = await elementInk(page, marked.locator('.property-table-key .clone-pill').first(), 1)
    const off = centreBelow(icon, bullet)
    expect(Math.abs(off), `the icon ${off.toFixed(2)}px below the bullet's middle`).toBeLessThanOrEqual(0.75)
    // After the name, close to it.
    expect(icon.left).toBeGreaterThan(name.right)
    expect(icon.left - name.right).toBeLessThan(16)
    // The name in the column of the other field's (their bullets' glyphs differ by type).
    const nameStart = (r: typeof marked) => r.locator('.property-table-key .block-title-cell').first().evaluate((el) => el.getBoundingClientRect().left)
    expect(Math.abs((await nameStart(marked)) - (await nameStart(other))), 'the names\' column').toBeLessThanOrEqual(0.75)
  } finally {
    await ws.close()
  }
})

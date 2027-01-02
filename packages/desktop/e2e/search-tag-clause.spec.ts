// A search node's tag clause is the shared chip picker with an op select
// (O2, [190]): "is one of" / "is all of" / "is none of" / "has a tag" /
// "has no tag", replacing a free-text box with an is/is-not toggle.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { Page } from 'playwright'
import { madeAt } from '../test-support/org-headings.js'
import { searchResults } from './search-panel.js'
import { choose } from './dropdowns.js'

const STAMP = '[2026-09-25 Thu 09:00]'
const SEARCH = 'aa000000-0000-4000-a000-000500000099'

const { drawer } = madeAt(STAMP)

// A search node asking for #album.
const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Shelf
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["album"]}]}}\n')}*** Kind of Blue  :album:
${drawer('aa000000-0000-4000-a000-000500000001')}*** Dune  :book:
${drawer('aa000000-0000-4000-a000-000500000002')}*** Songbook  :album:book:
${drawer('aa000000-0000-4000-a000-000500000003')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** album
*** book
`

async function openShelf(page: Page) {
  await gotoSection(page, 'Library')
  const row = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Shelf$/ }) }).first()
  await row.locator('.outline-item-toggle').first().click()
  await page.waitForTimeout(500)
  await expect(page.locator('.search-clause-tag')).toHaveCount(1)
}

test('a tag clause opens as "is one of" and widens with the picker', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    const clause = page.locator('.search-clause-tag')
    await expect(clause.locator('.search-clause-op-select')).toHaveText('is one of')
    await expect(clause.locator('.search-clause-chip')).toHaveText(['album'])

    // + tag opens the shared picker, listing every tag, album marked.
    await clause.locator('.search-clause-add-value').click()
    const popover = page.locator('.picker-popover')
    await expect(popover).toBeVisible()
    await expect(popover.locator('.picker-item')).toHaveText(['album', 'book'])

    // Keyboard: down to book, Enter picks it.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(clause.locator('.search-clause-chip')).toHaveText(['album', 'book'])
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)

    // Any of the two lists all three; all of them only the one carrying both.
    await page.waitForTimeout(1500)
    const org = workspaceText(ws.dir)
    expect(org).toContain('{"kind":"tag","op":"has-any","tags":["album","book"]}')

    await choose(clause.locator('.search-clause-op-select'), 'is all of')
    await page.waitForTimeout(1500)
    const all = workspaceText(ws.dir)
    expect(all).toContain('{"kind":"tag","op":"has-all","tags":["album","book"]}')

    await choose(clause.locator('.search-clause-op-select'), 'is none of')
    await page.waitForTimeout(1500)
    const none = workspaceText(ws.dir)
    expect(none).toContain('{"kind":"not","child":{"kind":"tag","op":"has-any","tags":["album","book"]}}')
  } finally {
    await ws.close()
  }
})

test('results follow the op', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    const clause = page.locator('.search-clause-tag')
    expect(await searchResults(page, 'Shelf')).toEqual(['Kind of Blue', 'Songbook'])

    await clause.locator('.search-clause-add-value').click()
    await page.locator('.picker-item', { hasText: 'book' }).click()
    await page.keyboard.press('Escape')
    expect(await searchResults(page, 'Shelf')).toEqual(['Dune', 'Kind of Blue', 'Songbook'])

    await choose(clause.locator('.search-clause-op-select'), 'is all of')
    expect(await searchResults(page, 'Shelf')).toEqual(['Songbook'])

    // The workspace's own structure (anchors, calendar nodes, tag blocks) is
    // never a result, so a negated op lists nothing here.
    await choose(clause.locator('.search-clause-op-select'), 'is none of')
    expect(await searchResults(page, 'Shelf')).toEqual([])

    await choose(clause.locator('.search-clause-op-select'), 'has no tag')
    await expect(clause.locator('.search-clause-add-value')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// TASKS.md, found 2026-09-30 by the backlog autopilot: an edit made inside
// the save's 250 ms debounce was lost when the view went, since the panel
// cancelled its pending save on unmount.
test('an op changed and left at once is saved', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    await choose(page.locator('.search-clause-tag .search-clause-op-select'), 'is none of')
    await page.keyboard.press('ControlOrMeta+1')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Calendar')
    await expect
      .poll(() => workspaceText(ws.dir))
      .toContain('{"kind":"not","child":{"kind":"tag","op":"has-any","tags":["album"]}}')
  } finally {
    await ws.close()
  }
})

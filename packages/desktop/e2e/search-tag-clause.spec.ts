// A search node's tag clause is the shared chip picker with an op select
// (O2, [190]): "is one of" / "is all of" / "is none of" / "has a tag" /
// "has no tag", replacing a free-text box with an is/is-not toggle.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-25 Thu 09:00]'
const SEARCH = 'aa000000-0000-4000-a000-000500000099'

const drawer = (id: string, extra = '') =>
  `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

// A search node whose stored query is in the legacy single-tag shape.
const SHELF = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Shelf
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","tag":"album"}]}}\n')}*** Kind of Blue  :album:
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

// The rows the search node lists. The same blocks sit in the Library beside
// it, so only rows inside the Shelf item count. The workspace's own
// structure (anchors, calendar nodes, tag blocks) is never a result, so a
// negated op lists nothing here.
async function results(page: Page): Promise<string[]> {
  await page.waitForTimeout(1000)
  return page.evaluate(() => {
    const own = [...document.querySelectorAll('.block-editor-input')].find(
      (el) => (el.textContent ?? '').trim() === 'Shelf',
    )
    const item = own?.closest('.outline-item')
    const out = new Set<string>()
    for (const el of item?.querySelectorAll('.block-editor-input') ?? []) {
      if (el === own) continue
      const t = (el.textContent ?? '').trim()
      if (t) out.add(t)
    }
    return [...out].sort()
  })
}

test('a legacy tag clause opens as "is one of" and widens with the picker', async () => {
  const ws = await launchWith(SHELF)
  const { page } = ws
  try {
    await openShelf(page)
    const clause = page.locator('.search-clause-tag')
    await expect(clause.locator('.search-clause-op-select')).toHaveValue('one-of')
    await expect(clause.locator('.search-clause-chip')).toHaveText(['album×'])

    // + tag opens the shared picker, listing every tag, album marked.
    await clause.locator('.search-clause-add-value').click()
    const popover = page.locator('.picker-popover')
    await expect(popover).toBeVisible()
    await expect(popover.locator('.picker-item')).toHaveText(['album', 'book'])

    // Keyboard: down to book, Enter picks it.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(clause.locator('.search-clause-chip')).toHaveText(['album×', 'book×'])
    await page.keyboard.press('Escape')
    await expect(popover).toHaveCount(0)

    // Any of the two lists all three; all of them only the one carrying both.
    await page.waitForTimeout(1500)
    const org = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    expect(org).toContain('{"kind":"tag","op":"has-any","tags":["album","book"]}')

    await clause.locator('.search-clause-op-select').selectOption('all-of')
    await page.waitForTimeout(1500)
    const all = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    expect(all).toContain('{"kind":"tag","op":"has-all","tags":["album","book"]}')

    await clause.locator('.search-clause-op-select').selectOption('none-of')
    await page.waitForTimeout(1500)
    const none = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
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
    expect(await results(page)).toEqual(['Kind of Blue', 'Songbook'])

    await clause.locator('.search-clause-add-value').click()
    await page.locator('.picker-item', { hasText: 'book' }).click()
    await page.keyboard.press('Escape')
    expect(await results(page)).toEqual(['Dune', 'Kind of Blue', 'Songbook'])

    await clause.locator('.search-clause-op-select').selectOption('all-of')
    expect(await results(page)).toEqual(['Songbook'])

    await clause.locator('.search-clause-op-select').selectOption('none-of')
    expect(await results(page)).toEqual([])

    await clause.locator('.search-clause-op-select').selectOption('not-set')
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
    await page.locator('.search-clause-tag .search-clause-op-select').selectOption('none-of')
    await page.keyboard.press('Meta+2')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Calendar')
    await expect
      .poll(() => readFileSync(join(ws.dir, 'workspace.org'), 'utf8'))
      .toContain('{"kind":"not","child":{"kind":"tag","op":"has-any","tags":["album"]}}')
  } finally {
    await ws.close()
  }
})

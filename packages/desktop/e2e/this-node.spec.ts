// "This node" in a clause (FD2, docs/plans/fields.md): a Node clause can
// name the block the search node sits under, kept as words in the file.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const OLD = '[2026-01-05 Mon 09:00]'
const SEARCH = 'fd200000-0000-4000-a000-000000000099'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${OLD}\n${extra}:END:\n`
const id = (n: number) => `fd200000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Reading list
${drawer(id(1))}**** Shelf
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}**** Dune
${drawer(id(2))}**** About the sea
${drawer(id(3))}*** Elsewhere
${drawer(id(4))}`

const org = (dir: string) => readFileSync(join(dir, 'workspace.org'), 'utf8')

/** The rows listed under the search node, by title. */
async function results(page: Page): Promise<string[]> {
  await page.waitForTimeout(1000)
  return page.evaluate(() => {
    const own = [...document.querySelectorAll('.block-editor-input')].find((el) => (el.textContent ?? '').trim() === 'Shelf')
    const item = own?.closest('.outline-item')
    const out = new Set<string>()
    for (const el of item?.querySelectorAll('.block-editor-input') ?? []) {
      if (el === own || el.closest('.search-setup-panel')) continue
      const t = (el.textContent ?? '').trim()
      if (t) out.add(t)
    }
    return [...out].sort()
  })
}

test('a Node clause can name this node, the block the search sits under', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Reading list$/ }) }).first()
      .locator('.outline-item-toggle').first().click()
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-toggle`).first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()

    await page.locator('.search-setup-actions button', { hasText: '+ Node' }).click()
    const clause = page.locator('.search-clause-row').last()
    await clause.locator('.search-clause-op-select').selectOption('child-of')
    await clause.locator('.search-clause-nodes .outline-item-add-row').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('this')
    await expect(page.locator('.picker-item').first()).toHaveText('This node')
    await page.keyboard.press('Enter')

    await expect(clause.locator('.search-clause-this')).toHaveText('This node')
    expect(await results(page)).toEqual(['About the sea', 'Dune'])
    await expect.poll(() => org(ws.dir)).toContain('{"kind":"relation","relation":"child-of","target":"this"}')
  } finally {
    await ws.close()
  }
})

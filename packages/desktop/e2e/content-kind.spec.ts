// What a block holds (FD3, docs/plans/fields.md): the Kind clause finds a
// date, a link or a number in a block's text, and follows an edit; its
// sense (is, is not) and its kind are two selects.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const OLD = '[2026-01-05 Mon 09:00]'
const SEARCH = 'fd300000-0000-4000-a000-000000000099'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${OLD}\n${extra}:END:\n`
const id = (n: number) => `fd300000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finds
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Call the bank <2026-10-12 Mon>
${drawer(id(1))}*** Read https://example.com
${drawer(id(2))}*** 42
${drawer(id(3))}*** Plain words
${drawer(id(4))}`

/** The rows listed under the search node, by title. */
async function results(page: Page): Promise<string[]> {
  await page.waitForTimeout(1000)
  return page.evaluate(() => {
    const own = [...document.querySelectorAll('.block-editor-input')].find((el) => (el.textContent ?? '').trim() === 'Finds')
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

test('the Kind clause finds a date, a link and a number in the text', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-toggle`).first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    await page.locator('.search-setup-actions button', { hasText: '+ Kind' }).click()
    const clause = page.locator('.search-clause-row').last()
    await clause.getByLabel('Kind', { exact: true }).selectOption({ label: 'a date' })
    await expect.poll(() => results(page)).toEqual(['Call the bank <2026-10-12 Mon>'])
    // The sense is its own select: "is not a date" finds the rest.
    await clause.getByLabel('Kind is or is not').selectOption({ label: 'is not' })
    await expect.poll(() => results(page)).toEqual(['42', 'Plain words', 'Read https://example.com'])
    await clause.getByLabel('Kind is or is not').selectOption({ label: 'is' })
    await clause.getByLabel('Kind', { exact: true }).selectOption({ label: 'a number' })
    await expect.poll(() => results(page)).toEqual(['42'])
    await clause.getByLabel('Kind', { exact: true }).selectOption({ label: 'a link' })
    await expect.poll(() => results(page)).toEqual(['Read https://example.com'])

    // An edit that makes a number of the plain row: the search finds it.
    await clause.getByLabel('Kind', { exact: true }).selectOption({ label: 'a number' })
    const plain = page.locator('.block-editor-input', { hasText: /^Plain words$/ }).first()
    await plain.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('7')
    await page.keyboard.press('Escape')
    await expect.poll(() => results(page)).toEqual(['42', '7'])
  } finally {
    await ws.close()
  }
})

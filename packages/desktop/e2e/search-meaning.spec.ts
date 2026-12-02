// The Meaning criterion (S4, docs/plans/s4-meaning-in-search-nodes.md),
// through the real panel, the real model and the real worker: the clause is
// authored in the panel, lands on the `:QUERY:` line with its window, and
// the results appear once the index can answer — with no visit, since the
// list fetches again when an indexing pass settles.

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-10-04 Sun 10:00]'
const SEARCH = 'ab000000-0000-4000-a000-000900000001'
const block = (id: string, text: string) => `*** ${text}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const COD = 'ab000000-0000-4000-a000-000900000002'
const TIRED = 'ab000000-0000-4000-a000-000900000003'
const SHOP = 'ab000000-0000-4000-a000-000900000004'
const BREAD = 'ab000000-0000-4000-a000-000900000005'

const ORG = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: ${STAMP}
:END:
*** Dinner
:PROPERTIES:
:ID: ${SEARCH}
:CREATED: ${STAMP}
:KIND: search
:QUERY: {"filter":{"kind":"all","children":[]}}
:END:
${block(COD, 'Receita de bacalhau com natas')}${block(TIRED, 'Estou estoirado, hoje deito-me cedo')}${block(SHOP, 'Reunião com a Lusomar sobre a loja online')}${block(BREAD, 'Comprar pão e leite')}`

const org = (dir: string) => workspaceText(dir)

async function openDinner(page: Page) {
  await gotoSection(page, 'Library')
  const row = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Dinner$/ }) }).first()
  await row.locator('.outline-item-toggle').first().click()
  await expect(page.locator('.search-setup-panel')).toBeVisible()
}

// The rows listed under the search node, by title.
async function results(page: Page): Promise<string[]> {
  await page.waitForTimeout(1000)
  return page.evaluate(() => {
    const own = [...document.querySelectorAll('.block-editor-input')].find(
      (el) => (el.textContent ?? '').trim() === 'Dinner',
    )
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

test('a meaning clause finds the closest block, and the list completes as the index does', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await openDinner(page)

    // Meaning · about "what to cook for dinner" · the 1 closest. The query
    // shares no word with the recipe, and the recipe is in Portuguese.
    await page.locator('.search-setup-actions button', { hasText: '+ Meaning' }).click()
    const clause = page.locator('.search-clause-row').last()
    await clause.locator('input[type="text"]').fill('what to cook for dinner')
    await clause.locator('input[type="number"]').fill('1')

    // The clause lands on the :QUERY: line, window included.
    await expect
      .poll(() => org(ws.dir), { timeout: 15_000 })
      .toContain('{"kind":"meaning","text":"what to cook for dinner","count":1}')

    // The index may still be filling; the list completes on its own once a
    // pass settles — no click, no visit.
    await expect
      .poll(() => results(page), { timeout: 120_000, intervals: [2000] })
      .toEqual(['Receita de bacalhau com natas'])

    // A full index shows no note under the clause.
    await expect(page.locator('.search-setup-panel .search-setup-empty', { hasText: 'Search by meaning is getting ready' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

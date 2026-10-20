// Related blocks (RB1, docs/plans/related-blocks.md), through the real model
// and worker: under a page's References, the blocks nearest it in meaning
// that nothing ties to it, its rows, its siblings and what links to it left
// out; Link copies a link to the block, and nothing is written.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `re000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const PAGE = id(1)
const BREAM = id(10)

// A page of fish recipes with two rows; beside it a sibling about grilling
// fish and a row linking to it; elsewhere, a baked sea bream and three
// things far from cooking.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Receitas de peixe
${drawer(PAGE)}**** Bacalhau com natas, no forno
${drawer(id(2))}**** Sardinhas assadas no carvão
${drawer(id(3))}*** Grelhar peixe no verão, com limão
${drawer(id(4))}*** Ver [[id:${PAGE}][as receitas]] para domingo
${drawer(id(5))}** Elsewhere
${drawer(id(6))}*** Dourada no forno com batatas e cebola
${drawer(BREAM)}*** Reunião com a Lusomar sobre a loja online
${drawer(id(11))}*** Estou estoirado, hoje deito-me cedo
${drawer(id(12))}*** Renovar o seguro do carro antes de março
${drawer(id(13))}`

test('a page lists what is near it in meaning and tied to it by nothing, and Copy Link copies a link', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Receitas de peixe'])

    // The index fills in the background; the section reads again until it can answer.
    const related = page.locator('.related-section .references-subsection')
    const bream = related.locator(`.outline-item-row[data-row-block-id="${BREAM}"]`)
    await expect(bream).toBeVisible({ timeout: 180_000 })
    // The nearest first.
    await expect(related.locator('.outline-item-row').first()).toHaveAttribute('data-row-block-id', BREAM)
    // Its own rows, its sibling and the row linking to it are tied to it already.
    for (const tied of [id(2), id(3), id(4), id(5)]) {
      await expect(related.locator(`.outline-item-row[data-row-block-id="${tied}"]`)).toHaveCount(0)
    }

    // Copy Link copies a link, and writes nothing.
    const before = readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
    await bream.locator('.references-entry-link-button', { hasText: 'Copy Link' }).click()
    await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(`aleph://id/${BREAM}`)
    await page.waitForTimeout(1500)
    expect(readFileSync(join(ws.dir, 'workspace.org'), 'utf8')).toBe(before)
  } finally {
    await ws.close()
  }
})

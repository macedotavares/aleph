// Related blocks (RB1, docs/plans/related-blocks.md), through the real model
// and worker: under a page's References, the blocks nearest it in meaning
// that nothing ties to it, its rows, its siblings and what links to it left
// out, what Unlinked mentions lists left out too, and nothing below the
// floor (RB1b); Link copies a link to the block, and nothing is written.
// A page filed in the Library lists a tagged item filed there too: siblings
// are counted by the page's own places in the outline (the answer of
// 2026-11-21).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { fileHolding, gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `re000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const PAGE = id(1)
const DISHES = id(10)
const NAMING = id(14)
const FAR = [id(11), id(12), id(13)]

// A page of fish recipes with two rows; beside it a sibling about grilling
// fish and a row linking to it; elsewhere, two fish dishes, one of them
// naming the page, and three things far from cooking. The app's model
// scores them, against the page, 0.928 for the row naming it (under
// Unlinked mentions, so never in Related), 0.919 for the dishes, and 0.69
// to 0.73 for the far three, under the floor of 0.88 (2026-11-16).
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Receitas de peixe
${drawer(PAGE)}**** Bacalhau com natas, no forno
${drawer(id(2))}**** Sardinhas assadas no carvão
${drawer(id(3))}*** Grelhar peixe no verão, com limão
${drawer(id(4))}*** Ver [[id:${PAGE}][as receitas]] para domingo
${drawer(id(5))}** Elsewhere
${drawer(id(6))}*** Bacalhau à Brás e sardinhas grelhadas: os pratos de peixe da casa
${drawer(DISHES)}*** Mais receitas de peixe: bacalhau com grão e sardinhas fritas
${drawer(NAMING)}*** Reunião com a Marenor sobre a loja online
${drawer(id(11))}*** Estou estoirado, hoje deito-me cedo
${drawer(id(12))}*** Renovar o seguro do carro antes de março
${drawer(id(13))}`

test('a page lists what is near it in meaning and tied to it by nothing, and Copy Link copies a link', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Receitas de peixe'])

    // The index fills in the background; the section reads again until it can answer.
    const related = page.locator('.related-section .references-subsection')
    const dishes = related.locator(`.outline-item-row[data-row-block-id="${DISHES}"]`)
    await expect(dishes).toBeVisible({ timeout: 180_000 })
    // The nearest first: the row naming the page is nearer, and listed
    // under Unlinked mentions alone.
    await expect(related.locator('.outline-item-row').first()).toHaveAttribute('data-row-block-id', DISHES)
    const unlinked = page.locator('.references-subsection', { hasText: 'Unlinked mentions' })
    await unlinked.locator('.disclosure-toggle, button').first().click()
    await expect(unlinked.locator(`.outline-item-row[data-row-block-id="${NAMING}"]`)).toBeVisible()
    // Its own rows, its sibling and the row linking to it are tied to it
    // already, and the far three sit under the floor.
    for (const out of [id(2), id(3), id(4), id(5), NAMING, ...FAR]) {
      await expect(related.locator(`.outline-item-row[data-row-block-id="${out}"]`)).toHaveCount(0)
    }

    // Copy Link copies a link, and writes nothing.
    const before = workspaceText(ws.dir)
    await dishes.locator('.references-entry-link-button', { hasText: 'Copy Link' }).click()
    await expect.poll(() => ws.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(`aleph://id/${DISHES}`)
    await expect(page.locator('.toast')).toHaveText('Link copied')
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir)).toBe(before)
  } finally {
    await ws.close()
  }
})

// The same page, named by a dinner's field as well as placed under Home, so
// the Library files it (docs/plans/exact-clones.md, decision 7) beside the
// fish dishes, tagged and filed there too. Beside it under Home, the row
// about grilling fish.
const ITEM = id(20)
const HOLDER = id(21)
const FIELD = id(22)
const FILED = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Receitas de peixe
${drawer(PAGE)}**** Bacalhau com natas, no forno
${drawer(id(2))}**** Sardinhas assadas no carvão
${drawer(id(3))}*** Grelhar peixe no verão, com limão
${drawer(id(4))}** Elsewhere
${drawer(id(6))}*** Jantar de sábado com os vizinhos
${drawer(HOLDER, `:prato: [[id:${PAGE}][Receitas de peixe]]\n`)}*** Bacalhau à Brás e sardinhas grelhadas: os pratos de peixe da casa  :receita:
${drawer(ITEM)}*** Reunião com a Marenor sobre a loja online
${drawer(id(11))}*** Estou estoirado, hoje deito-me cedo
${drawer(id(12))}*** Renovar o seguro do carro antes de março
${drawer(id(13))}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** prato
${drawer(FIELD, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')}`

test('a page filed in the Library lists a tagged item filed beside it, and leaves out the row beside it under the Notebook', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(FILED)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${PAGE}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Receitas de peixe'])
    // Both are written in full under the Library.
    await expect.poll(() => fileHolding(ws.dir, PAGE)).toMatch(/library/)
    expect(fileHolding(ws.dir, ITEM)).toMatch(/library/)

    const related = page.locator('.related-section .references-subsection')
    await expect(related.locator(`.outline-item-row[data-row-block-id="${ITEM}"]`)).toBeVisible({ timeout: 180_000 })
    // Its rows, the row beside it under Home and the dinner whose field
    // names it stay out.
    for (const out of [id(2), id(3), id(4), HOLDER]) {
      await expect(related.locator(`.outline-item-row[data-row-block-id="${out}"]`)).toHaveCount(0)
    }
  } finally {
    await ws.close()
  }
})

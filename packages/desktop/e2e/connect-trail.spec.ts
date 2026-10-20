// "Connect X to Y" (TQ1, docs/plans/trail-queries.md): Connect… on a row's
// menu takes the row as X and opens the block picker for Y; the answer opens
// as a page, each path a group of its stops, every stop its row with the hop
// into it read before its text, the first "from". With nothing joining the
// two the page says so; a stop's bullet opens it, and Back returns. Through
// the real model and worker (TQ2), two recipes nothing you wrote joins are
// joined by meaning, the one path shown under a line that says so.

import { expect, test } from '@playwright/test'
import type { SemanticStatus } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `ct000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const MEET = id(1)
const CAROL = id(2)
const DUARTE = id(3)

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Kickoff Aurora
${drawer(MEET, `:participantes: [[id:${CAROL}][Carolina Pires]]\n:participantes+: [[id:${DUARTE}][Duarte Vaz]]\n`)}*** Carolina Pires
${drawer(CAROL)}*** Duarte Vaz
${drawer(DUARTE)}*** a lonely row
${drawer(id(4))}*** another lonely row
${drawer(id(5))}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** participantes
${drawer(id(10), ':TYPE: search-result\n:INVERSE: Reuniões\n')}`

function rowOf(page: Page, title: string) {
  return page
    .locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}$`) }) })
    .first()
}

async function connect(page: Page, from: string, to: string) {
  await rowOf(page, from).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Connect…' }).click()
  await expect(page.locator('.picker-popover')).toBeVisible()
  await expect(page.locator('.picker-search')).toBeFocused()
  await page.keyboard.type(to)
  await expect(page.locator('.picker-item .suggestion-row-title').first()).toHaveText(to)
  await page.keyboard.press('Enter')
  await expect(page.locator('.connect-view')).toBeVisible()
}

test('Connect… opens the paths between two rows, each stop read by its hop', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // Nothing joins two rows that only share Home.
    await gotoSection(page, 'Home')
    await connect(page, 'a lonely row', 'another lonely row')
    await expect(page.locator('.connect-note')).toHaveText('Nothing joins them within 6 hops.')
    await expect(page.locator('.connect-result')).toHaveCount(0)

    await gotoSection(page, 'Home')
    await connect(page, 'Carolina Pires', 'Duarte Vaz')
    await expect(page.locator('.connect-title')).toHaveText('Carolina Pires → Duarte Vaz')

    const first = page.locator('.connect-result').first()
    await expect(first.locator('.disclosure-toggle-label')).toHaveText('3 stops')
    await expect(first.locator('.row-lead')).toHaveText(['from →', 'Reuniões →', 'participantes →'])
    await expect(first.locator('.block-editor-input')).toHaveText(['Carolina Pires', 'Kickoff Aurora', 'Duarte Vaz'])

    // A stop opens as a References entry does, a double click on its bullet,
    // and Back returns to the answer.
    await first.locator(`.outline-item-row[data-row-block-id="${MEET}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Kickoff Aurora'])
    await page.keyboard.press('Meta+[')
    await expect(page.locator('.connect-title')).toHaveText('Carolina Pires → Duarte Vaz')

    // The group folds on its disclosure.
    await first.locator('.disclosure-toggle').click()
    await expect(first.locator('.row-lead')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

const BREAM = id(20)
const OTHER_BREAM = id(21)

// Two baked sea breams under two lists of fish recipes, beside two rows far
// from cooking; nothing links any of them. The real model scores the two
// recipes 0.97, well over the threshold (0.86 for a sea bream and a sea
// bass under lists named apart).
const MEANING_ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Receitas de peixe
${drawer(id(22))}**** Dourada no forno com batatas e cebola
${drawer(BREAM)}*** Mais receitas de peixe
${drawer(id(23))}**** Dourada assada no forno com batatas e cebola roxa
${drawer(OTHER_BREAM)}*** Reunião com a Lusomar sobre a loja online
${drawer(id(24))}*** Renovar o seguro do carro antes de março
${drawer(id(25))}`

async function indexed(page: Page): Promise<void> {
  await expect.poll(async () => {
    const s = await page.evaluate(() =>
      (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<SemanticStatus> } }).aleph.invoke('semantic_status', {}))
    return s.total > 0 && s.indexed === s.total && !s.indexing
  }, { timeout: 180_000, intervals: [500] }).toBe(true)
}

test('with no explicit path, the closest path by meaning, marked', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(MEANING_ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${id(22)}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Receitas de peixe'])
    await indexed(page)
    await connect(page, 'Dourada no forno com batatas e cebola', 'Dourada assada no forno com batatas e cebola roxa')

    await expect(page.locator('.connect-note')).toHaveText('No explicit path joins them. The closest by meaning:')
    const results = page.locator('.connect-result')
    await expect(results).toHaveCount(1)
    await expect(results.locator('.disclosure-toggle-label')).toHaveText('2 stops · 1 by meaning')
    const leads = results.locator('.row-lead')
    await expect(leads.first()).toHaveText('from →')
    await expect(leads.nth(1)).toHaveText(/^close in meaning 0\.\d\d →$/)
    await expect(results.locator('.outline-item-row').nth(1)).toHaveAttribute('data-row-block-id', OTHER_BREAM)
    // Its words on a dashed underline, its score in tabular figures.
    const reason = leads.nth(1).locator('.row-lead-reason')
    await expect(reason).toHaveCSS('text-decoration-style', 'dashed')
    await expect(leads.nth(1).locator('.row-lead-score')).toHaveCSS('font-variant-numeric', 'tabular-nums')
  } finally {
    await ws.close()
  }
})

test('Connect…’s picker finds Y by meaning, as Cmd+F does', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(MEANING_ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await indexed(page)
    await rowOf(page, 'Reunião com a Lusomar sobre a loja online').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Connect…' }).click()
    await expect(page.locator('.picker-search')).toBeFocused()
    // A phrase no row holds (TQ4): the text search alone lists nothing, and
    // Cmd+F's list finds the recipes by meaning. The picker opens on the
    // blocks edited last, the car's row among them, so its leaving says the
    // list answers the phrase.
    const titles = page.locator('.picker-item .suggestion-row-title')
    await expect(titles.filter({ hasText: 'Renovar o seguro do carro antes de março' })).toHaveCount(1)
    await page.keyboard.type('baked sea bream')
    await expect(titles.filter({ hasText: 'Renovar o seguro do carro antes de março' })).toHaveCount(0)
    await expect(titles.first()).toHaveText(/^Dourada (no|assada no) forno com batatas e cebola/)
    const picked = (await titles.first().textContent())!.trim()
    await page.keyboard.press('Enter')
    await expect(page.locator('.connect-title')).toHaveText(`Reunião com a Lusomar sobre a loja online → ${picked}`)
  } finally {
    await ws.close()
  }
})

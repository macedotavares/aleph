// "Connect X to Y" (TQ1, docs/plans/trail-queries.md): Connect… on a row's
// menu takes the row as X and opens the block picker for Y, which offers
// only the blocks a question from X reaches by what you wrote, and says so
// when it reaches nothing (What Connect… offers). The answer opens as a
// page, each path a group of its stops, every stop its row with the hop into
// it read before its text, the first "from"; a stop's bullet opens it, and
// Back returns. Through the real model and worker (TQ2), two recipes a row
// joins show a path by meaning beside it; once the row is gone, a kept
// trail's Answer again shows the one path by meaning under a line saying
// that nothing you wrote joins them. The picker finds by meaning (TQ4).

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

async function openConnect(page: Page, from: string) {
  await rowOf(page, from).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Connect…' }).click()
  await expect(page.locator('.picker-popover')).toBeVisible()
  await expect(page.locator('.picker-search')).toBeFocused()
}

async function connect(page: Page, from: string, to: string) {
  await openConnect(page, from)
  await page.keyboard.type(to)
  await expect(page.locator('.picker-item .suggestion-row-title').first()).toHaveText(to)
  await page.keyboard.press('Enter')
  await expect(page.locator('.connect-view')).toBeVisible()
}

test('Connect… offers what a row reaches, and opens the paths, each stop read by its hop', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // A row that only shares Home reaches nothing, and the picker says so.
    await gotoSection(page, 'Home')
    await openConnect(page, 'a lonely row')
    await expect(page.locator('.picker-empty')).toHaveText('Nothing connects to it within 6 hops.')
    await expect(page.locator('.picker-item')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.picker-popover')).toHaveCount(0)

    // Carolina reaches the meeting, and Duarte through it, and nothing else;
    // typing searches those alone.
    await openConnect(page, 'Carolina Pires')
    const titles = page.locator('.picker-item .suggestion-row-title')
    await expect(titles).toHaveCount(2)
    await expect(titles.filter({ hasText: /^Kickoff Aurora$/ })).toHaveCount(1)
    await expect(titles.filter({ hasText: /^Duarte Vaz$/ })).toHaveCount(1)
    await page.keyboard.type('lonely')
    await expect(page.locator('.picker-empty')).toHaveText('No connected blocks match.')
    await page.keyboard.press('Escape')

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
const FISH = id(22)
const MORE_FISH = id(23)
const MEETING = id(24)
const CAR = id(25)
const READING = id(26)

// Two baked sea breams under two lists of fish recipes, beside two rows far
// from cooking, and a row to read that mentions both lists, the meeting and
// the car: the one way between the breams by what you wrote. The real model
// scores the two recipes 0.97, well over the threshold (0.86 for a sea bream
// and a sea bass under lists named apart).
const MEANING_ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Receitas de peixe
${drawer(FISH)}**** Dourada no forno com batatas e cebola
${drawer(BREAM)}*** Mais receitas de peixe
${drawer(MORE_FISH)}**** Dourada assada no forno com batatas e cebola roxa
${drawer(OTHER_BREAM)}*** Reunião com a Lusomar sobre a loja online
${drawer(MEETING)}*** Renovar o seguro do carro antes de março
${drawer(CAR)}*** Para ler: [[id:${FISH}][Receitas de peixe]], [[id:${MORE_FISH}][Mais receitas de peixe]], [[id:${MEETING}][a reunião]] e [[id:${CAR}][o seguro]]
${drawer(READING)}`

async function indexed(page: Page): Promise<void> {
  await expect.poll(async () => {
    const s = await page.evaluate(() =>
      (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<SemanticStatus> } }).aleph.invoke('semantic_status', {}))
    return s.total > 0 && s.indexed === s.total && !s.indexing
  }, { timeout: 180_000, intervals: [500] }).toBe(true)
}

test('a path by meaning beside what you wrote; once that is gone, Answer again shows the closest by meaning, marked', async () => {
  test.setTimeout(240_000)
  const ws = await launchWith(MEANING_ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await page.locator(`.outline-item-row[data-row-block-id="${FISH}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['Receitas de peixe'])
    await indexed(page)
    await connect(page, 'Dourada no forno com batatas e cebola', 'Dourada assada no forno com batatas e cebola roxa')

    // The row to read joins them; the meaning hop is a way beside it.
    const byMeaning = page.locator('.connect-result', {
      has: page.locator('.disclosure-toggle-label', { hasText: /^2 stops · 1 by meaning$/ }),
    })
    await expect(byMeaning).toHaveCount(1)
    const leads = byMeaning.locator('.row-lead')
    await expect(leads.first()).toHaveText('from →')
    await expect(leads.nth(1)).toHaveText(/^close in meaning 0\.\d\d →$/)
    await expect(byMeaning.locator('.outline-item-row').nth(1)).toHaveAttribute('data-row-block-id', OTHER_BREAM)
    // Its words on a dashed underline, its score in tabular figures.
    const reason = leads.nth(1).locator('.row-lead-reason')
    await expect(reason).toHaveCSS('text-decoration-style', 'dashed')
    await expect(leads.nth(1).locator('.row-lead-score')).toHaveCSS('font-variant-numeric', 'tabular-nums')
    await expect(page.locator('.connect-note')).toHaveCount(0)

    // Keep the way through the row to read, then let the row go.
    const explicit = page.locator('.connect-result', { has: page.locator(`.outline-item-row[data-row-block-id="${READING}"]`) })
    await explicit.locator('.connect-result-action', { hasText: 'Keep' }).click()
    await expect(explicit.locator('.connect-result-action')).toHaveText(['Kept'])
    await page.evaluate(
      (blockId) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<unknown> } }).aleph.invoke('trash_block', { blockId }),
      READING,
    )
    await indexed(page)
    await explicit.locator('.connect-result-action').click()
    await expect(page.locator('.hoist-title')).toHaveText([/^Dourada no forno com batatas e cebola → Dourada assada/])

    // Nothing you wrote joins them now: the one path by meaning, under its line.
    const again = page.locator('.trail-again-section')
    await again.locator('.disclosure-toggle').first().click()
    await expect(again.locator('.connect-note')).toContainText([
      'No explicit path joins them. The closest by meaning:',
      'The kept path is no longer among the answers.',
    ])
    await expect(again.locator('.connect-result')).toHaveCount(1)
    await expect(again.locator('.connect-result .disclosure-toggle-label').first()).toHaveText('2 stops · 1 by meaning')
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
    // blocks the meeting reaches, edited last, the car's row among them (the
    // row to read mentions both), so its leaving says the list answers the
    // phrase.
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

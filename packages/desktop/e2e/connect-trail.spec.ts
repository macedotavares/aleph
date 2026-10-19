// "Connect X to Y" (TQ1, docs/plans/trail-queries.md): Connect… on a row's
// menu takes the row as X and opens the block picker for Y; the answer opens
// as a page, each path a group of its stops, every stop its row with the hop
// into it read before its text, the first "from". With nothing joining the
// two the page says so; a stop's bullet opens it, and Back returns.

import { expect, test } from '@playwright/test'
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
    await expect(first.locator('.disclosure-toggle-label')).toHaveText('3 stops · all explicit')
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

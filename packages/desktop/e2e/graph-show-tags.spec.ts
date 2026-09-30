// The graph's "Show tags" switch, off on first load (TASKS.md, filed
// 2026-09-30): the tag rings and their dashed edges are hidden, by CSS with
// the layout untouched, until the switch brings them back, and the choice
// holds for the session. A tagged block stays in view whatever it links to:
// its tag says it matters (decided 2026-09-30).

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-30 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ANA = 'ee000000-0000-4000-a000-000000000001'
const RUI = 'ee000000-0000-4000-a000-000000000002'
const EVA = 'ee000000-0000-4000-a000-000000000003'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ana  :person:
${drawer(ANA)}*** Rui knows [[id:${ANA}][Ana]]
${drawer(RUI)}*** Eva  :person:
${drawer(EVA)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

const switchRow = (page: Page, label: string) =>
  page.locator('.graph-control-row', { hasText: label })

test('tags are hidden as the graph opens, come back with the switch, and stay for the session', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    const ana = page.locator(`[data-graph-node="${ANA}"]`)
    const eva = page.locator(`[data-graph-node="${EVA}"]`)
    const ring = page.locator('[data-graph-node="tag:person"]')
    const dashed = page.locator('.graph-edge--supertag')
    await expect(ana).toBeVisible()
    await expect(ring).toHaveCount(1)
    await expect(ring).toBeHidden()
    await expect(dashed.first()).toBeHidden()
    // Eva is linked to nothing, and stays.
    await expect(eva).toBeVisible()

    // Searching for the tag's name finds nothing while it is hidden.
    await page.locator('.graph-search-input').fill('person')
    await expect(page.locator('.graph-node--match')).toHaveCount(0)
    await page.locator('.graph-search-input').fill('')

    // Ana's one link is from Rui, who is untagged: with both switches off,
    // Ana stays too, and search skips Rui.
    await switchRow(page, 'Show untagged').click()
    await expect(page.locator(`[data-graph-node="${RUI}"]`)).toBeHidden()
    await expect(ana).toBeVisible()
    await page.locator('.graph-search-input').fill('Rui')
    await expect(page.locator('.graph-node--match')).toHaveCount(0)
    await page.locator('.graph-search-input').fill('')
    await switchRow(page, 'Show untagged').click()

    const toggle = switchRow(page, 'Show tags')
    await expect(toggle.locator('.graph-toggle')).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await expect(ring).toBeVisible()
    await expect(dashed.first()).toBeVisible()

    await gotoSection(page, 'Home')
    await gotoSection(page, 'Graph')
    await expect(page.locator('[data-graph-node="tag:person"]')).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('"Show in graph" on an untagged block turns "Show untagged" on', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Graph')
    const untagged = switchRow(page, 'Show untagged')
    await untagged.click()
    await expect(untagged.locator('.graph-toggle')).toHaveAttribute('aria-checked', 'false')

    await gotoSection(page, 'Home')
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Rui knows/ }) })
      .first()
      .locator('.block-editor-input')
      .first()
      .click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Show in graph' }).click()

    await expect(page.locator(`[data-graph-node="${RUI}"]`)).toBeVisible()
    await expect(untagged.locator('.graph-toggle')).toHaveAttribute('aria-checked', 'true')
  } finally {
    await ws.close()
  }
})

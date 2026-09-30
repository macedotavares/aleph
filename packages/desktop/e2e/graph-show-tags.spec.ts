// The graph's "Show tags" switch, off on first load (TASKS.md, filed
// 2026-09-30): the tag rings and their dashed edges are hidden, by CSS with
// the layout untouched, until the switch brings them back, and the choice
// holds for the session. A tagged block the rings alone held hides with them.

import { expect, test } from '@playwright/test'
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
    // Eva is linked to nothing: only the tag held the node, so it hides too.
    await expect(eva).toHaveCount(1)
    await expect(eva).toBeHidden()

    // Searching for the tag's name, or for Eva, finds nothing while hidden.
    await page.locator('.graph-search-input').fill('person')
    await expect(page.locator('.graph-node--match')).toHaveCount(0)
    await page.locator('.graph-search-input').fill('Eva')
    await expect(page.locator('.graph-node--match')).toHaveCount(0)
    await page.locator('.graph-search-input').fill('')

    // Ana's one link is from Rui, who is untagged: with both switches off
    // nothing visible holds the node either.
    const untagged = page.locator('.graph-control-row', { hasText: 'Show untagged' })
    await untagged.click()
    await expect(page.locator(`[data-graph-node="${RUI}"]`)).toBeHidden()
    await expect(ana).toBeHidden()
    await untagged.click()
    await expect(ana).toBeVisible()

    const toggle = page.locator('.graph-control-row', { hasText: 'Show tags' })
    await expect(toggle.locator('.graph-toggle')).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await expect(ring).toBeVisible()
    await expect(dashed.first()).toBeVisible()
    await expect(eva).toBeVisible()

    await gotoSection(page, 'Home')
    await gotoSection(page, 'Graph')
    await expect(page.locator('[data-graph-node="tag:person"]')).toBeVisible()
  } finally {
    await ws.close()
  }
})

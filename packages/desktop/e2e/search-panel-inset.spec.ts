// A search node's setup panel starts where the property table does: under
// the left of its heading's chevron, as Properties and References do
// (2026-10-10). It sat a step in, under the heading's label, until then.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const OLD = '[2026-01-05 Mon 09:00]'
const SEARCH = 'aa000000-0000-4000-a000-000800000099'
const STAGE = 'a1000000-0000-4000-a000-000800000001'
const TODO = 'aa000000-0000-4000-a000-000800000021'
const DUNE = 'aa000000-0000-4000-a000-000800000002'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${OLD}\n${extra}:END:\n`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Shelf
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}*** Dune
${drawer(DUNE, `:stage: [[id:${TODO}][Todo]]\n`)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** stage
${drawer(STAGE, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}**** Options
${drawer('cc000000-0000-4000-a000-000800000001', ':KIND: options\n')}***** Todo
${drawer(TODO)}`

function row(page: Page, title: string) {
  return page
    .locator('.outline-item-row[data-row-key]', {
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}\u200b?$`) }),
    })
    .first()
}

/** How far the section's box starts from the left of its heading's chevron. */
async function insetOf(page: Page, heading: string) {
  const item = page.locator('.block-properties-item', { has: page.locator('.disclosure-toggle-label', { hasText: heading }) }).first()
  const icon = present(await item.locator('.disclosure-toggle-icon').first().boundingBox())
  const box = present(await item.locator('.property-table, .search-setup-panel').first().boundingBox())
  return Math.round((box.x - icon.x) * 10) / 10
}

test('the setup panel starts under the chevron, where the property table does, hoisted and in a row', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'Shelf').locator('.outline-item-bullet').first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    const inRow = await insetOf(page, 'Search')

    await row(page, 'Shelf').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Shelf')
    const hoisted = await insetOf(page, 'Search')

    // Back at Home's root through the home crumb, then the property table.
    await page.locator('.breadcrumb-bar .crumb').first().click()
    await row(page, 'Dune').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Dune')
    const table = await insetOf(page, 'Properties')

    expect(inRow).toBe(table)
    expect(hoisted).toBe(table)
  } finally {
    await ws.close()
  }
})

// The first result keeps room above it (2026-10-20): it sat on the panel's
// bottom edge.
const BOOKS = 'aa000000-0000-4000-a000-000800000098'
const RESULTS = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Books
${drawer(BOOKS, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["book"]}]}}\n')}*** Dune  :book:
${drawer(DUNE)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

/** Pixels from the setup panel's bottom edge to the top of the first row under it. */
async function roomUnderPanel(page: Page) {
  const panel = present(await page.locator('.search-setup-panel').first().boundingBox())
  const bottom = panel.y + panel.height
  const rows = await page.locator('.outline-item-row[data-row-key]').evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().top),
  )
  const below = rows.filter((top) => top >= bottom - 1).sort((a, b) => a - b)
  return Math.round(present(below[0]) - bottom)
}

test('the first result starts a step below the setup panel, hoisted and in a row', async () => {
  const ws = await launchWith(RESULTS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await row(page, 'Books').locator('.outline-item-bullet').first().click()
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    await page.waitForTimeout(600)
    expect(await roomUnderPanel(page)).toBeGreaterThanOrEqual(8)

    await row(page, 'Books').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Books')
    await expect(page.locator('.search-setup-panel')).toBeVisible()
    await page.waitForTimeout(600)
    expect(await roomUnderPanel(page)).toBeGreaterThanOrEqual(8)
  } finally {
    await ws.close()
  }
})

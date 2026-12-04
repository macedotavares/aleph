// Unhoisting goes back where the hoist came from. A tagged node's home is its
// Library entry, and until 2026-09-28 every hoist took the home path, so a
// node hoisted from today's page came back out into the Library.

import { expect, test } from '@playwright/test'
import { dayHeading, monthHeading } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'
import { awayFromMidnight } from '../test-support/away-from-midnight.js'

// A run that crosses midnight between the runner's clock and the app's would
// name two days: the spec waits out the minutes around midnight first
// (test-support/away-from-midnight.ts, docs/test-audit.md, EA11).
await awayFromMidnight()

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ANA = 'hr000000-0000-4000-a000-000000000001'
const RUI = 'hr000000-0000-4000-a000-000000000002'

const now = new Date()

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Rui  :person:
${drawer(RUI)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** ${now.getFullYear()}
**** ${monthHeading(now.getFullYear(), now.getMonth() + 1)}
***** ${dayHeading(now.getFullYear(), now.getMonth() + 1, now.getDate())}
****** Ana  :person:
${drawer(ANA)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** person
`

const row = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()

async function hoistAndReturn(page: Page, id: string, name: string, by: 'bullet' | 'keys' = 'bullet') {
  if (by === 'bullet') {
    await row(page, id).locator('.outline-item-bullet').first().dblclick()
  } else {
    await row(page, id).locator('.block-editor-input').first().click()
    await page.keyboard.press('ControlOrMeta+Period')
  }
  await expect(page.locator('.hoist-title')).toHaveText(name)
  await expect(page.locator('.breadcrumb-bar .crumb', { hasText: 'Library' })).toHaveCount(0)

  // One level up: the page the hoist came from.
  await page.locator('.breadcrumb-bar .crumb').last().click()
  await expect(page.locator('.hoist-title')).toHaveCount(0)
  await expect(row(page, id)).toBeVisible()
  await expect(page.locator('.section-title', { hasText: 'Library' })).toHaveCount(0)
}

test.describe('unhoisting returns where the hoist came from', () => {
  test('a tagged node hoisted from today goes back to today', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Calendar')
      await expect(row(page, ANA)).toBeVisible()
      await hoistAndReturn(page, ANA, 'Ana')
    } finally {
      await ws.close()
    }
  })

  test('a tagged node hoisted from the Notebook goes back to the Notebook', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Notebook')
      await expect(row(page, RUI)).toBeVisible()
      await hoistAndReturn(page, RUI, 'Rui')
    } finally {
      await ws.close()
    }
  })

  test("Cmd+. from today keeps today's path too", async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Calendar')
      await expect(row(page, ANA)).toBeVisible()
      await hoistAndReturn(page, ANA, 'Ana', 'keys')
    } finally {
      await ws.close()
    }
  })

  test('Cmd+[ after Cmd+. goes back to today', async () => {
    const ws = await launchWith(SOURCE)
    try {
      const { page } = ws
      await gotoSection(page, 'Calendar')
      await row(page, ANA).locator('.block-editor-input').first().click()
      await page.keyboard.press('ControlOrMeta+Period')
      await expect(page.locator('.hoist-title')).toHaveText('Ana')
      await page.keyboard.press('ControlOrMeta+BracketLeft')
      await expect(page.locator('.hoist-title')).toHaveCount(0)
      await expect(row(page, ANA)).toBeVisible()
      await expect(page.locator('.section-title', { hasText: 'Library' })).toHaveCount(0)
    } finally {
      await ws.close()
    }
  })
})

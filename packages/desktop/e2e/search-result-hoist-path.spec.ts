// A hoisted search result's breadcrumbs (backlog item 1236): a result with
// one other place opens through that place, as a jump does, and not through
// the search node it was hoisted from. A result with several places keeps the
// trail through the search node.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'

const STAMP = '[2026-12-09 Wed 10:00]'
const { drawer } = madeAt(STAMP, STAMP)
const SEARCH = 'rh000000-0000-4000-a000-000000000001'
const SOLO = 'rh000000-0000-4000-a000-000000000002'
const TWIN = 'rh000000-0000-4000-a000-000000000003'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Finder
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"text","text":"apple"}]}}\n')}*** Projects
${drawer('rh000000-0000-4000-a000-000000000004')}**** Alpha
${drawer('rh000000-0000-4000-a000-000000000005')}***** apple solo
${drawer(SOLO)}**** apple twin
${drawer(TWIN)}*** Elsewhere
${drawer('rh000000-0000-4000-a000-000000000006')}**** [[id:${TWIN}][apple twin]]
** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

async function hoistResult(page: import('playwright').Page, id: string, title: string) {
  await rowOf(page, id).locator('.outline-item-bullet').first().dblclick()
  await expect(page.locator('.hoist-title')).toHaveText(title)
  return page.locator('.breadcrumb-bar .crumb').allTextContents()
}

test('a hoisted search result with one other place shows that place, not the search node', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const finder = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Finder$/ }) }).first()
    await finder.locator('.outline-item-toggle').first().click()
    await expect(rowOf(page, SOLO)).toBeVisible()
    await expect(rowOf(page, TWIN)).toBeVisible()
    const solo = await hoistResult(page, SOLO, 'apple solo')
    expect(solo.join(' ')).toContain('Alpha')
    expect(solo.join(' ')).not.toContain('Finder')

    // A result with two other places keeps the trail through the search.
    await page.keyboard.press('ControlOrMeta+[')
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    const twin = await hoistResult(page, TWIN, 'apple twin')
    expect(twin.join(' ')).toContain('Finder')
  } finally {
    await ws.close()
  }
})

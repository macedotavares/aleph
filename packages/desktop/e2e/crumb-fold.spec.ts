// A path stays on one line (2026-10-07): crumbs that don't fit fold
// into a `…` after the first, which lists them in a popover, and a pick
// opens the place (lib/crumb-fold.ts, Crumbs.tsx).

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const { drawer } = madeAt(STAMP)
const LEVELS = [
  'The first level with a long enough name',
  'The second level with a long enough name',
  'The third level with a long enough name',
  'The fourth level with a long enough name',
  'The fifth level with a long enough name',
  'The sixth level with a long enough name',
  'The seventh level, the page',
]
const id = (i: number) => `cf000000-0000-4000-a000-00000000000${i + 1}`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${LEVELS.map((l, i) => `${'*'.repeat(i + 3)} ${l}\n${drawer(id(i))}`).join('')}`

const bar = (page: Page) => page.locator('.breadcrumb-bar')

test('a deep path stays on one line, folding its middle into a … that lists it', async () => {
  const ws = await launchWith(ORG)
  const page = ws.page
  try {
    await gotoSection(page, 'Notebook')
    for (let i = 0; i < LEVELS.length; i++) {
      await page.locator(`.outline-item-row[data-row-block-id="${id(i)}"] .outline-item-bullet`).first().dblclick()
      await expect(page.locator('.hoist-title').last()).toHaveText(present(LEVELS[i]))
    }

    // One line: the bar is one crumb tall.
    const crumb = present(await bar(page).locator('.crumb-slot:not(.crumb-slot--folded) .crumb').first().boundingBox())
    const box = present(await bar(page).boundingBox())
    expect(box.height).toBeLessThan(crumb.height * 1.8 + 8)

    // Home, then the …, then the last levels.
    const shown = bar(page).locator('.crumb-slot:not(.crumb-slot--folded) .crumb')
    await expect(shown.first()).toHaveText('Notebook')
    await expect(shown.last()).toHaveAttribute('title', present(LEVELS[5]))
    // The path ends at its last crumb: a chevron between crumbs, none after the last (the answer of 2026-11-17).
    await expect(bar(page).locator('.crumb-slot:not(.crumb-slot--folded)').last().locator('.crumb-sep')).toBeHidden()
    await expect(bar(page).locator('.crumb-slot:not(.crumb-slot--folded)').first().locator('.crumb-sep')).toBeVisible()
    const more = bar(page).locator('.crumb-more')
    await expect(more).toBeVisible()
    const folded = await bar(page).locator('.crumb-slot--folded .crumb').count()
    expect(folded).toBeGreaterThan(0)

    // The popover lists the folded levels, in order, and a pick opens one.
    await more.click()
    const items = page.locator('.crumb-menu .crumb')
    await expect(items).toHaveCount(folded)
    await expect(items.first()).toHaveAttribute('title', present(LEVELS[0]))
    await items.first().click()
    await expect(page.locator('.crumb-menu')).toHaveCount(0)
    await expect(page.locator('.hoist-title').last()).toHaveText(present(LEVELS[0]))

    // A path that fits folds nothing.
    await expect(bar(page).locator('.crumb-more')).toBeHidden()
  } finally {
    await ws.close()
  }
})

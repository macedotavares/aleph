// A Trash entry under a page the Library holds alone starts its path with
// the Library's icon, as Home's and the Calendar's start theirs (your word of
// 2026-11-16, two rows of a parked backlog item whose path began at the item:
// "why do these two nodes' breadcrumbs begin at a regular node … and not
// home, library or calendar?"). A link in a trashed row opens its target, a
// jump Back returns from; a link to a trashed node goes nowhere and is
// struck through (your question the same day: "is there a good reason to
// disable links in trashed rows?").

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { centreBelow, elementInk, textInk } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const TARGET = 'tl000000-0000-4000-a000-000000000001'
const GONE = 'tl000000-0000-4000-a000-000000000002'
const PARKED = 'tl000000-0000-4000-a000-000000000003'
const ROW = 'tl000000-0000-4000-a000-000000000004'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Target
${drawer(TARGET)}*** Gone too
${drawer(GONE)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Parked page  :feature:
${drawer(PARKED)}**** a row linking [[id:${TARGET}][Target]] and [[id:${GONE}][Gone too]]
${drawer(ROW)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** feature
${drawer('tl000000-0000-4000-a000-000000000005')}`

const trash = (page: Page, blockId: string) => page.evaluate(
  (id) => (window as unknown as { aleph: { invoke: (c: string, a: unknown) => Promise<void> } }).aleph.invoke('trash_block', { blockId: id }),
  blockId,
)

test('an entry under a page the Library holds alone starts its path with the Library’s icon, which opens the Library', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await trash(page, ROW)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    const crumbs = entry.locator('.crumbs--compact .crumb-slot:not(.crumb-slot--folded) .crumb')
    await expect(crumbs).toHaveCount(2)
    await expect(crumbs.first()).toHaveClass(/crumb--icon/)
    await expect(crumbs.first()).toHaveAttribute('title', 'Library')
    await expect(crumbs.first().locator('.icon')).toHaveCount(1)
    await expect(crumbs.nth(1)).toHaveText('Parked page')
    // Its ink over the row's first letter, and level with the page's name,
    // to the pixel's three quarters, in both themes: the Library's outline
    // starts nearer its box's edge than Home's (SECTION_ICON_BEARING).
    const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const icon = await elementInk(page, crumbs.first().locator('.icon'), 0)
      const letter = await textInk(page, entry.locator(':scope > .references-entry-row .block-editor-input').first(), 'a')
      const capital = await textInk(page, crumbs.nth(1), 'P')
      expect(Math.abs(icon.left - letter.left), `${theme}: ${icon.left} ${letter.left}`).toBeLessThanOrEqual(0.75)
      expect(Math.abs(centreBelow(icon, capital)), `${theme}: ${JSON.stringify(icon)} ${JSON.stringify(capital)}`).toBeLessThanOrEqual(0.75)
    }
    await page.evaluate((t) => {
      if (t === null) document.documentElement.removeAttribute('data-theme')
      else document.documentElement.setAttribute('data-theme', t)
    }, before)
    await crumbs.first().click()
    await expect(page.locator('.section-title', { hasText: 'Library' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a link in a trashed row opens its target, Back returns to the Trash, and a link to a trashed node is struck through', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await trash(page, GONE)
    await trash(page, ROW)
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry').filter({ hasText: 'a row linking' })
    await expect(entry).toHaveCount(1)
    const link = (name: string) => entry.locator('.references-entry-row .inline-link', { hasText: name }).first()
    // A link to a live node, styled as one.
    await expect(link('Target')).not.toHaveAttribute('data-trashed', 'true')
    await link('Target').click()
    await expect(page.locator('.hoist-title')).toHaveText('Target')
    await page.keyboard.press('ControlOrMeta+[')
    await expect(page.locator('.trash-entry').filter({ hasText: 'a row linking' })).toBeVisible()
    // A link to a node in the trash: nowhere to go, struck through.
    await expect(link('Gone too')).toHaveAttribute('data-trashed', 'true')
    await link('Gone too').click()
    await page.waitForTimeout(300)
    await expect(page.locator('.hoist-title')).toHaveCount(0)
    await expect(page.locator('.trash-entry').filter({ hasText: 'a row linking' })).toBeVisible()
  } finally {
    await ws.close()
  }
})

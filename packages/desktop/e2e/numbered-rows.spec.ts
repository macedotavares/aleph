// Numbered rows (docs/plans/numbered-rows.md, backlog #145): Numbers in View…
// shows each row's place in its list, and the rows under those carry on from
// it. Kept in the node's drawer as `:NUMBERED: t`; off writes nothing. A
// number follows the row it stands before when the row moves, and a document,
// whose headings are not numbered yet, offers no switch.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { editorWithText, rowOf } from './rows.js'

const RECIPE = 'nr000000-0000-4000-a000-000000000001'
const id = (n: number) => `nr000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Recipe
${drawer(RECIPE)}**** Shop
${drawer(id(1))}**** Cook
${drawer(id(2))}***** Chop
${drawer(id(3))}***** Fry
${drawer(id(4))}**** Serve
${drawer(id(5))}`

const main = (page: Page): Locator => page.locator('.app-main:not(.app-main--side)')

const drawerOf = (ws: Workspace, blockId: string): string => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${blockId}`)
  return at === -1 ? '' : text.slice(at, text.indexOf(':END:', at))
}

/** Each row under the page that shows a number, in order: the number and the row's text. */
const numbered = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.app-main:not(.app-main--side) .outline-item-row[data-row-block-id] > .row-number')].map((el) => {
      const text = el.closest('.outline-item-row')?.querySelector(':scope > .block-title-cell')?.textContent ?? ''
      return `${el.textContent} ${text.replace('\u200b', '').trim()}`
    }),
  )

async function openRecipe(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await rowOf(page, RECIPE).locator('.outline-item-bullet').first().dblclick()
  await expect(main(page).locator('.hoist-title')).toHaveText(['Recipe'])
}

async function openPanel(page: Page): Promise<Locator> {
  const panel = page.locator('.view-panel-body').first()
  if (!(await panel.isVisible())) await page.locator('.page-view-button').click()
  await expect(panel).toBeVisible()
  return panel
}

const settled = (page: Page) => page.waitForFunction(() => !document.documentElement.classList.contains('view-fading'))

const chip = (page: Page) => main(page).locator('.view-chip', { hasText: 'Numbered' })

test('Numbers in View… numbers the rows and those under them, follows a moved row, and is kept in the drawer', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await openRecipe(page)
    await expect(main(page).locator('.row-number')).toHaveCount(0)

    let panel = await openPanel(page)
    await panel.getByRole('switch', { name: 'Number the nodes' }).click()
    await settled(page)
    await expect(chip(page)).toBeVisible()
    await rowOf(page, id(2)).locator('.outline-item-toggle').first().click()
    await expect.poll(() => numbered(page)).toEqual(['1 Shop', '2 Cook', '2.1 Chop', '2.2 Fry', '3 Serve'])
    await expect.poll(() => drawerOf(ws, RECIPE)).toContain(':NUMBERED: t')

    // A row moved takes the number of the place it lands in.
    await editorWithText(page, 'Serve').click()
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp')
    await expect.poll(() => numbered(page)).toEqual(['1 Shop', '2 Serve', '3 Cook', '3.1 Chop', '3.2 Fry'])

    // A document numbers nothing yet, so it offers no switch and says nothing of numbers.
    panel = await openPanel(page)
    await panel.locator('button', { hasText: 'Document' }).first().click()
    await settled(page)
    await expect(panel.getByRole('switch', { name: 'Number the nodes' })).toHaveCount(0)
    await expect(chip(page)).toHaveCount(0)
    await expect(main(page).locator('.row-number')).toHaveCount(0)
    await panel.locator('button', { hasText: 'Outline' }).first().click()
    await settled(page)
    await expect(main(page).locator('.row-number').first()).toBeVisible()

    await ws.relaunch()
    await openRecipe(ws.page)
    await expect.poll(() => numbered(ws.page)).toEqual(['1 Shop', '2 Serve', '3 Cook', '3.1 Chop', '3.2 Fry'])

    panel = await openPanel(ws.page)
    await panel.getByRole('switch', { name: 'Number the nodes' }).click()
    await settled(ws.page)
    await expect(main(ws.page).locator('.row-number')).toHaveCount(0)
    await expect(chip(ws.page)).toHaveCount(0)
    await expect.poll(() => drawerOf(ws, RECIPE)).not.toContain(':NUMBERED:')
  } finally {
    await ws.close()
  }
})

// A list's filter (docs/plans/view-filter.md): View…'s Filter row keeps the
// rows a search node's criteria match, each under its parents, with the
// search node's own editor. Kept in the file as `:FILTER_QUERY:` and after a
// relaunch; its line says how many rows match; a row typed out of the
// filter stays until it's left; Clear brings every row back.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const LIST = 'vf000000-0000-4000-a000-000000000001'
const id = (n: number) => `vf000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Week
${drawer(LIST)}**** Meeting with Ana
${drawer(id(1))}***** Talk about the budget
${drawer(id(2))}***** Book the room
${drawer(id(3))}**** Buy milk
${drawer(id(4))}**** Project
${drawer(id(5))}***** A step
${drawer(id(6))}****** The budget's detail
${drawer(id(7))}`

const drawerOf = (ws: Workspace, blockId: string) => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${blockId}`)
  return at === -1 ? '' : text.slice(at, text.indexOf(':END:', at))
}
const text = (page: Page, s: string) => page.locator('.block-editor-input', { hasText: new RegExp(`^${s}$`) }).first()
/** Every row's text under the list, in the order shown, depth first. */
const shownUnder = (page: Page) =>
  page.evaluate((list) => {
    const item = document.querySelector(`.outline-item-row[data-row-block-id="${list}"]`)?.parentElement
    return [...(item?.querySelectorAll(':scope > .outline-item-children .outline-item-row .block-editor-input') ?? [])].map((el) => el.textContent ?? '')
  }, LIST)

/** Opens a row's list, by its bullet. */
const open = (page: Page, blockId: string) => page.locator(`.outline-item-row[data-row-block-id="${blockId}"]`).first().locator('.outline-item-bullet').first().click()

async function openView(page: Page): Promise<void> {
  await text(page, 'Week').click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'View…' }).click()
  await expect(page.locator('.view-panel')).toBeVisible()
}

test('a filter keeps the matching rows under their parents, in the file and after a relaunch, until Clear', async () => {
  const ws = await launchWith(SOURCE)
  let { page } = ws
  try {
    await gotoSection(page, 'Home')
    for (const row of [LIST, id(1), id(5), id(6)]) await open(page, row)
    await expect.poll(() => shownUnder(page)).toEqual(['Meeting with Ana', 'Talk about the budget', 'Book the room', 'Buy milk', 'Project', 'A step', "The budget's detail"])
    await openView(page)
    const panel = page.locator('.view-panel')
    await panel.getByRole('button', { name: 'None' }).click()
    await panel.locator('.search-setup-actions button', { hasText: '+ Text' }).click()
    await panel.locator('.search-clause-row').last().locator('input').fill('budget')
    // Each match under its parents; the rest left out.
    await expect.poll(() => shownUnder(page)).toEqual(['Meeting with Ana', 'Talk about the budget', 'Project', 'A step', "The budget's detail"])
    await expect.poll(() => drawerOf(ws, LIST)).toContain(':FILTER_QUERY: {"filter":{"kind":"all","children":[{"kind":"text","text":"budget"}]}}')
    await page.keyboard.press('Escape')
    await expect(page.locator('.view-panel')).toHaveCount(0)
    // Its line says so, with the count.
    const chip = page.locator('.view-chip').first()
    await expect(chip).toContainText('Filtered: 2 of 7')

    // A row typed out of the filter stays until it's left.
    await text(page, 'Talk about the budget').click()
    await page.keyboard.press('Meta+a')
    await page.keyboard.type('Talk about the room')
    await page.waitForTimeout(600)
    await expect(text(page, 'Talk about the room')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => shownUnder(page)).toEqual(['Project', 'A step', "The budget's detail"])
    await expect(chip).toContainText('Filtered: 1 of 7')

    // After a relaunch, as it was.
    page = await ws.relaunch()
    await gotoSection(page, 'Home')
    await expect.poll(() => shownUnder(page)).toEqual(['Project', 'A step', "The budget's detail"])

    // Clear: every row back, and the drawer as it was.
    await page.locator('.view-chip-clear').first().click()
    await expect.poll(() => shownUnder(page)).toEqual(['Meeting with Ana', 'Talk about the room', 'Book the room', 'Buy milk', 'Project', 'A step', "The budget's detail"])
    await expect.poll(() => drawerOf(ws, LIST)).not.toContain(':FILTER_QUERY:')
  } finally {
    await ws.close()
  }
})

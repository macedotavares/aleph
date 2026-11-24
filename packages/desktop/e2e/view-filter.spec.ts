// A list's filter (docs/plans/view-filter.md): View…'s Filter row keeps the
// rows a search node's criteria match, each under its parents, with the
// search node's own editor. Kept in the file as `:FILTER_QUERY:` and after a
// relaunch; its line says how many rows match; a row typed out of the
// filter stays until it's left; Clear brings every row back. The panel
// opens wide with the filter's editor, Sort and Group on one line, inside
// the outline area, and fits a narrow window.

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
    await expect(chip).toHaveAttribute('title', '2 of the 7 nodes under it match the filter, each shown under its parents.')

    // A row typed out of the filter stays until it's left.
    await text(page, 'Talk about the budget').click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Talk about the room')
    await page.waitForTimeout(600)
    await expect(text(page, 'Talk about the room')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => shownUnder(page)).toEqual(['Project', 'A step', "The budget's detail"])
    await expect(chip).toContainText('Filtered: 1 of 7')
    await expect(chip).toHaveAttribute('title', '1 of the 7 nodes under it matches the filter, shown under its parents.')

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

/** Each part's box in the window, by selector inside the panel; null where none. */
const boxes = (page: Page) =>
  page.evaluate(() => {
    const box = (el: Element | null) => {
      if (el === null) return null
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2 }
    }
    const panel = document.querySelector('.view-panel')
    const main = box(document.querySelector('.app-main'))!
    const side = box(document.querySelector('aside.sidebar'))
    return {
      panel: box(panel),
      // The outline area: the main area less the sidebar over its left edge.
      area: { left: side !== null && side.right > main.left ? side.right : main.left, right: main.right },
      sort: box(panel?.querySelector('[aria-label="Sort by"]') ?? null),
      group: box(panel?.querySelector('[aria-label="Group by"]') ?? null),
      completed: box(panel?.querySelector('[aria-label="Completed tasks"]') ?? null),
      filter: box(panel?.querySelector('.search-setup-actions') ?? null),
      scrolls: (panel?.scrollWidth ?? 0) > (panel?.clientWidth ?? 0) + 1,
    }
  })

test('the panel opens wide with its filter, Sort and Group on one line, Completed after them, inside the outline area', async () => {
  const ws = await launchWith(SOURCE.replace(`:ID: ${LIST}\n`, `:ID: ${LIST}\n:SORT: created desc\n`))
  const { page } = ws
  try {
    await ws.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1280, 820))
    await page.waitForTimeout(400)
    await gotoSection(page, 'Home')
    await openView(page)
    let b = await boxes(page)
    expect(b.filter).not.toBeNull()
    expect(b.panel!.right - b.panel!.left).toBeGreaterThanOrEqual(600)
    // One line, the sort's direction shown too.
    await expect(page.locator('.view-panel').getByRole('radiogroup', { name: 'Sort direction' })).toBeVisible()
    expect(Math.abs(b.sort!.mid - b.group!.mid)).toBeLessThanOrEqual(1)
    // Completed follows on the line, wrapping to the next where this one is full.
    expect(b.completed!.right).toBeLessThanOrEqual(b.panel!.right)
    expect(b.panel!.left).toBeGreaterThanOrEqual(b.area.left)
    expect(b.panel!.right).toBeLessThanOrEqual(b.area.right)
    expect(b.scrolls).toBe(false)
    // Filter's label above its editor, which view-panel-layout.spec.ts measures.
    await expect(page.locator('.view-panel .view-panel-row--filter > .view-panel-label')).toHaveText('Filter')
    await page.keyboard.press('Escape')

    // A narrow window, the sidebar showing: the panel keeps clear of it, inside
    // the outline area and no wider than its room, its line wrapping.
    await ws.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(700, 820))
    await page.waitForTimeout(400)
    await openView(page)
    b = await boxes(page)
    expect(b.area.left).toBeGreaterThan(0)
    expect(b.panel!.left).toBeGreaterThanOrEqual(b.area.left)
    expect(b.panel!.right).toBeLessThanOrEqual(b.area.right)
    expect(b.scrolls).toBe(false)
    expect(b.filter).not.toBeNull()
  } finally {
    await ws.close()
  }
})

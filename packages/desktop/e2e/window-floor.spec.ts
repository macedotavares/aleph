// The main column is never narrower than the sidebar's default width (#2230):
// the window's edge stops there, the sidebar drags no wider than leaves it,
// the side pane gives way to it, and a window kept smaller opens at it.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { SIDE_PANE_MIN_WIDTH, SIDEBAR_DEFAULT_WIDTH } from '@aleph/shared'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'

/** The sidebar's own least width (`lib/sidebar-width.ts`). */
const SIDEBAR_MIN = 180
const PLAN = 'wf000000-0000-4000-a000-000000000001'
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A plan for the harbour
${drawer(PLAN)}`

const leastWidth = (ws: Workspace) => ws.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getMinimumSize()[0] ?? 0)
const width = (ws: Workspace) => ws.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getContentBounds().width ?? 0)
const resize = (ws: Workspace, to: number) =>
  ws.app.evaluate(({ BrowserWindow }, w) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(w, 700)
  }, to)
const zoom = (ws: Workspace, to: number) =>
  ws.app.evaluate(({ BrowserWindow }, factor) => {
    BrowserWindow.getAllWindows()[0]?.webContents.setZoomFactor(factor)
  }, to)

/** What is left between the sidebar (or the window's left) and the side pane (or its right). */
const column = (page: Page) =>
  page.evaluate(() => {
    const hidden = document.querySelector('.app-layout--sidebar-hidden') !== null
    const left = hidden ? 0 : (document.querySelector('.sidebar')?.getBoundingClientRect().right ?? 0)
    const right = document.querySelector('.side-pane')?.getBoundingClientRect().left ?? window.innerWidth
    return Math.round(right - left)
  })

async function dragSidebar(page: Page, to: number): Promise<void> {
  // Its inner half, the sidebar clipping the rest; a hover waits for a sidebar still sliding in.
  await page.locator('.sidebar-resize-handle').hover({ position: { x: 1, y: 300 } })
  await page.mouse.down()
  await page.mouse.move(to, 300, { steps: 5 })
  await page.mouse.up()
}

test('the window, the sidebar and the side pane leave the main column the sidebar’s default width', async () => {
  const ws = await launchWith(SOURCE)
  let { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const floor = SIDEBAR_DEFAULT_WIDTH
    await expect.poll(() => leastWidth(ws)).toBe(floor + floor)

    // Zoomed in, the page's pixels are larger, and the window holds as many of them.
    await zoom(ws, 1.5)
    await expect.poll(() => leastWidth(ws)).toBe((floor + floor) * 1.5)
    await zoom(ws, 1)
    await expect.poll(() => leastWidth(ws)).toBe(floor + floor)

    // The sidebar drags no wider than the window leaves it, and the window's least width follows it.
    await resize(ws, 560)
    await expect.poll(() => width(ws)).toBe(560)
    await dragSidebar(page, 540)
    await expect.poll(() => leastWidth(ws)).toBe(560)
    expect(await column(page)).toBe(floor)

    // Hidden, the sidebar takes nothing; shown again, the window grows back to hold it.
    await page.getByRole('button', { name: 'Hide sidebar' }).click()
    await expect.poll(() => leastWidth(ws)).toBe(floor)
    await resize(ws, floor)
    await expect.poll(() => width(ws)).toBe(floor)
    await page.getByRole('button', { name: 'Show sidebar' }).click()
    await expect.poll(() => width(ws)).toBe(560)

    // The side pane opens in a window that grows for it, and gives way as the window narrows.
    await resize(ws, 1200)
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1200)
    // Left past the sidebar's own least: the main column's least is unchanged by it.
    await dragSidebar(page, 0)
    await expect.poll(() => leastWidth(ws)).toBe(SIDEBAR_MIN + floor)
    await dragSidebar(page, floor)
    await expect.poll(() => leastWidth(ws)).toBeGreaterThan(SIDEBAR_MIN + floor)
    const sidebar = (await leastWidth(ws)) - floor
    await resize(ws, 500)
    await rowOf(page, PLAN).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    const withPane = sidebar + floor + SIDE_PANE_MIN_WIDTH
    await expect.poll(() => leastWidth(ws)).toBe(withPane)
    await expect.poll(() => width(ws)).toBe(withPane)
    await expect.poll(() => column(page)).toBe(floor)
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--side-pane-kept', '960px')
    })
    await expect.poll(() => column(page)).toBe(floor)

    // Kept smaller from a launch before this rule, the window opens at its least width.
    await page
      .locator('.side-pane')
      .getByRole('button', { name: /^Close/ })
      .first()
      .click()
    await expect.poll(() => leastWidth(ws)).toBe(sidebar + floor)
    page = await ws.relaunch(async () => {
      const file = join(ws.dir, 'userdata', 'window-state.json')
      const kept = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      writeFileSync(file, JSON.stringify({ ...kept, width: 300, maximized: false }))
    })
    await expect.poll(() => width(ws)).toBe(sidebar + floor)
  } finally {
    await ws.close()
  }
})

const TIDES = 'wf000000-0000-4000-a000-000000000002'
const NOTES = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Tide tables for the long walk round the northern headland and back
${drawer(TIDES)}**** Ask the harbour office which mornings the causeway stays dry
${drawer('wf000000-0000-4000-a000-000000000003')}***** Bring the old map
${drawer('wf000000-0000-4000-a000-000000000004')}`

/** The page's padding and what it leaves the text, and any bullet the column cuts off, in the column `of`. */
const measure = (page: Page, of: string) =>
  page.evaluate((selector) => {
    const main = document.querySelector<HTMLElement>(selector)
    const inner = main?.querySelector<HTMLElement>('.app-main-inner')
    const row = main?.querySelector<HTMLElement>('.outline-item-row')
    const cell = row?.querySelector('.block-title-cell')
    if (!main || !inner || !row || !cell) throw new Error('no page')
    const style = getComputedStyle(inner)
    const pane = main.classList.contains('app-main--side')
    const edge = pane ? main.getBoundingClientRect().left : (document.querySelector('.sidebar')?.getBoundingClientRect().right ?? 0)
    const cut = [...main.querySelectorAll('.outline-item-bullet')].filter((bullet) => {
      const box = bullet.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + 1, box.top + box.height / 2)
      // A row below the view is asked about by its sides alone.
      const below = box.top + box.height / 2 > window.innerHeight
      return box.left < edge || box.right > main.getBoundingClientRect().right || (!below && !bullet.contains(hit))
    }).length
    return {
      padding: [parseFloat(style.paddingLeft), parseFloat(style.paddingRight)],
      page: Math.round(inner.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)),
      text: Math.round(row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight) - cell.getBoundingClientRect().left),
      sideways: main.scrollWidth - main.clientWidth,
      bullets: main.querySelectorAll('.outline-item-bullet').length,
      cut,
    }
  }, of)

test('a page’s side padding narrows with its column, and is as it was at the usual widths', async () => {
  const ws = await launchWith(NOTES)
  const { page } = ws
  const main = '.app-main:not(.app-main--side)'
  try {
    await gotoSection(page, 'Notebook')
    await rowOf(page, TIDES).first().locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator(`${main} .hoist-title`)).toBeVisible()
    const shots = process.env['E2E_SHOTS']
    const shoot = async (name: string) => {
      if (shots === undefined) return
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme })
        await page.evaluate((t) => {
          document.documentElement.setAttribute('data-theme', t)
        }, theme)
        await page.screenshot({ path: join(shots, `${name}-${theme}.png`) })
      }
    }

    await resize(ws, 1100)
    await expect.poll(() => width(ws)).toBe(1100)
    // Past the page's arrival and the column's travel.
    await page.waitForTimeout(600)
    const usual = await measure(page, main)
    console.log('usual', JSON.stringify(usual))
    await shoot('usual')

    await resize(ws, SIDEBAR_DEFAULT_WIDTH * 2)
    await expect.poll(() => column(page)).toBe(SIDEBAR_DEFAULT_WIDTH)
    await page.waitForTimeout(600)
    const least = await measure(page, main)
    console.log('least', JSON.stringify(least))
    await shoot('least')

    await page.getByRole('button', { name: 'Hide sidebar' }).click()
    await resize(ws, SIDEBAR_DEFAULT_WIDTH)
    await expect.poll(() => width(ws)).toBe(SIDEBAR_DEFAULT_WIDTH)
    await page.waitForTimeout(600)
    const hidden = await measure(page, main)
    console.log('hidden', JSON.stringify(hidden))
    await shoot('least-sidebar-hidden')
    await page.getByRole('button', { name: 'Show sidebar' }).click()

    await resize(ws, 500)
    await rowOf(page, 'wf000000-0000-4000-a000-000000000003').first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    await expect.poll(() => column(page)).toBe(SIDEBAR_DEFAULT_WIDTH)
    await expect(page.locator('.side-pane .outline-item-row').first()).toBeVisible()
    await page.waitForTimeout(600)
    const pane = await measure(page, '.side-pane .app-main')
    console.log('pane', JSON.stringify(pane))
    await shoot('least-with-pane')

    for (const at of [usual, least, hidden, pane]) {
      expect(at.bullets).toBeGreaterThan(0)
      expect(at.cut).toBe(0)
      expect(at.sideways).toBe(0)
    }
    // As it was: 24 px a side on the main page at a usual width, and in the side pane at its narrowest.
    expect(usual.padding).toEqual([24, 24])
    expect(usual.page).toBe(720 - 48)
    expect(pane.padding).toEqual([24, 24])
    // At the least column the text has more than the padding used to leave it.
    expect(least.padding[0]).toBeLessThanOrEqual(8)
    expect(least.padding[1]).toBeLessThanOrEqual(12)
    // 137 px of page and 83 of this row's text with the full padding.
    expect(least.page).toBeGreaterThanOrEqual(170)
    expect(least.text).toBeGreaterThanOrEqual(115)
    expect(hidden.padding[0]).toBeGreaterThanOrEqual(12)
  } finally {
    await ws.close()
  }
})

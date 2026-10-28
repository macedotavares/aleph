// A control that can't act keeps its look under the pointer (your Inbox,
// 2026-10-28: "the Today button is disabled but has a hover state ... check
// for other instances"): Today on today's page, the row menu's Delete where a
// row can't be deleted, and the switcher's row for the open workspace. Each
// beside an enabled one of its kind, which does change, so the hover is known
// to reach the window.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-28 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row
${drawer('dh000000-0000-4000-a000-000000000001')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}`

/** What a hover can change, once its transition has run. */
async function look(page: Page, el: Locator): Promise<string> {
  await page.waitForTimeout(400)
  return el.evaluate((e) => {
    const s = getComputedStyle(e)
    return [s.backgroundColor, s.color, s.borderColor, s.opacity].join(' | ')
  })
}

/** Its look away from the pointer and under it. */
async function hovered(page: Page, el: Locator): Promise<[string, string]> {
  await page.mouse.move(0, 0)
  const away = await look(page, el)
  await el.hover()
  return [away, await look(page, el)]
}

test('a disabled control keeps its look under the pointer, and an enabled one beside it changes', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // Today's page: Today can't act, Previous day can.
    await gotoSection(page, 'Calendar')
    const today = page.locator('.calendar-nav .calendar-nav-today')
    await expect(today).toBeDisabled()
    const [todayAway, todayOver] = await hovered(page, today)
    expect(todayOver).toBe(todayAway)
    const previous = page.locator('.calendar-nav .calendar-nav-btn', { hasText: 'Previous day' })
    const [previousAway, previousOver] = await hovered(page, previous)
    expect(previousOver).not.toBe(previousAway)

    // A day's menu: Delete can't act, History can.
    await page.locator('.section-title').click({ button: 'right' })
    const del = page.locator('.block-context-menu-item', { hasText: 'Delete block' })
    await expect(del).toBeDisabled()
    const [delAway, delOver] = await hovered(page, del)
    expect(delOver).toBe(delAway)
    const history = page.locator('.block-context-menu-item', { hasText: 'History' })
    const [historyAway, historyOver] = await hovered(page, history)
    expect(historyOver).not.toBe(historyAway)
    await page.keyboard.press('Escape')

    // The switcher: the open workspace's row opens nothing.
    await page.locator('.sidebar-workspace-trigger').click()
    const current = page.locator('.recent-workspace.is-current .recent-workspace-main')
    await expect(current).toHaveAttribute('aria-disabled', 'true')
    const [currentAway, currentOver] = await hovered(page, current)
    expect(currentOver).toBe(currentAway)
  } finally {
    await ws.close()
  }
})

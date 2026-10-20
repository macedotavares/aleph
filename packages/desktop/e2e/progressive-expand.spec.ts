// Cmd+Opt+→ opens the outline a level at a time, past a properties table.
// Plain Cmd+←/→ is the Mac caret gesture and leaves the outline alone.
//
// Filed 2026-09-26: Cmd+→ (as the gesture then was) didn't expand all the way when a properties table
// was open. The table's key cells are rows with placements (the definitions),
// so they counted as the deepest level, and every press "expanded" them.
//
// Filed 2026-10-16: Cmd+Opt+← closed one level in the continuous calendar,
// then did nothing. A clone collapsed while its source was open kept its
// body mounted at zero height, so the outline still counted it open and
// every press stopped there.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const ORG = ONE_PROPERTY_ONE_TAG.replace(
  '*** in progress',
  '**** step one\n***** a detail under it\n*** in progress',
)

test('Cmd+Opt+→ reaches a grandchild beside an open properties table', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const detail = page.locator('.block-editor-input', { hasText: /^a detail under it$/ })
    await expect(detail).toHaveCount(0)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    // The first press opens "Write the thing": its properties and "step one".
    await page.keyboard.press('Meta+Alt+ArrowRight')
    await expect(page.locator('.block-properties-item')).toHaveCount(1)
    await expect(page.locator('.block-editor-input', { hasText: /^step one$/ })).toBeVisible()
    // The second opens "step one", whatever the table holds.
    await page.keyboard.press('Meta+Alt+ArrowRight')
    await expect(detail).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('Cmd+←/→ move the caret to the ends of the line and expand nothing', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    const title = page.locator('.block-editor-input', { hasText: 'Write the thing' }).first()
    await title.click()
    await page.keyboard.press('Meta+ArrowLeft')
    await page.keyboard.type('A')
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.type('Z')
    await expect(title).toHaveText('AWrite the thingZ')
    await expect(page.locator('.block-editor-input', { hasText: /^step one$/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

const STAMP = '[2026-10-17 Sat 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ALPHA = 'c1000000-0000-4000-a000-00000000000a'

/** A node with a child, and a clone of it under a sibling: the child shows twice once both are open. */
const CLONE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** alpha
${drawer(ALPHA)}**** alpha's child
${drawer('c1000000-0000-4000-a000-00000000000c')}*** beta
${drawer('c1000000-0000-4000-a000-00000000000b')}**** [[id:${ALPHA}][alpha]]
`

test('Cmd+Opt+← closes a clone while its source stays open, and the next press closes the next level', async () => {
  const ws = await launchWith(CLONE)
  const { page } = ws
  try {
    await page.locator('.sidebar-item-label', { hasText: 'Home' }).first().click()
    const child = page.locator('.block-editor-input', { hasText: /^alpha's child$/ })
    await page.locator('.block-editor-input', { hasText: /^beta$/ }).click()
    await page.keyboard.press('Meta+Alt+ArrowRight')
    await page.keyboard.press('Meta+Alt+ArrowRight')
    await expect(child).toHaveCount(2)
    // The clone closes: its child leaves, body and all, the source's stays.
    await page.keyboard.press('Meta+Alt+ArrowLeft')
    await expect(child).toHaveCount(1)
    await expect.poll(() => page.locator('.outline-item-children').count()).toBe(2)
    // Then alpha and beta.
    await page.keyboard.press('Meta+Alt+ArrowLeft')
    await expect(child).toHaveCount(0)
    await expect(page.locator('.block-editor-input', { hasText: /^alpha$/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pad = (n: number) => String(n).padStart(2, '0')
const now = new Date()
const CALENDAR = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** ${now.getFullYear()}
**** ${now.getFullYear()}-${pad(now.getMonth() + 1)} ${MONTHS[now.getMonth()]}
***** ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${DAYS[now.getDay()]}
****** a row today
******* under it
`
const CALENDAR_STATE = 'aleph:outliner-expanded:00000000-0000-0000-0000-000000000003'

test('in the continuous calendar Cmd+Opt+← stops at the days, and leaves a day open on its month page', async () => {
  const ws = await launchWith(CALENDAR)
  const { page } = ws
  try {
    await page.evaluate(() => window.aleph.setWorkspaceSettings({ calendar: { continuous: true } }))
    await page.reload()
    const today = page.locator('.outline-item.is-day-heading', { has: page.locator('.day-heading-label', { hasText: 'Today' }) })
    await expect(today).toBeVisible()
    // Today's row open on its month's page: the stream shares that page's state.
    const dayKey = (await today.locator(':scope > .outline-item-row').getAttribute('data-row-key'))!
    await page.evaluate(([store, key]) => localStorage.setItem(store!, JSON.stringify([key])), [CALENDAR_STATE, dayKey])
    await page.reload()
    await expect(today).toBeVisible()
    await page.locator('.block-editor-input', { hasText: /^a row today$/ }).click()
    await page.keyboard.press('Meta+Alt+ArrowRight')
    await expect(page.locator('.block-editor-input', { hasText: /^under it$/ })).toBeVisible()
    await page.keyboard.press('Meta+Alt+ArrowLeft')
    await expect(page.locator('.block-editor-input', { hasText: /^under it$/ })).toHaveCount(0)
    // Nothing left to close but the days, which stay open, here and on their page.
    await page.keyboard.press('Meta+Alt+ArrowLeft')
    await page.keyboard.press('Meta+Alt+ArrowLeft')
    await expect(page.locator('.block-editor-input', { hasText: /^a row today$/ })).toBeVisible()
    const stored = await page.evaluate((store) => JSON.parse(localStorage.getItem(store) ?? '[]') as string[], CALENDAR_STATE)
    expect(stored).toContain(dayKey)
  } finally {
    await ws.close()
  }
})

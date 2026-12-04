// Undoing the only row of a day hands the caret to the day's +, where it
// started. It used to land at the end of the first row in the day's
// references: the focus keeper took that row for the one that moved up into
// the gone row's place (TASKS.md, 2026-10-07).

import { expect, test } from '@playwright/test'
import { launchWith } from './workspace.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const MEETING = 'uo000000-0000-4000-a000-000000000001'
const WHEN = 'uo000000-0000-4000-a000-000000000002'
const DAY = 'uo000000-0000-4000-a000-000000000003'

// The day has no rows of its own; the meeting's date names it, so it shows
// in the day's references.
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Meeting with Clara
${drawer(MEETING, `:when: [[id:${DAY}][2026-10-08]]\n`)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** 2026-10 October
***** 2026-10-08 Thursday
${drawer(DAY)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** when
${drawer(WHEN, ':TYPE: date\n:MULTI: false\n')}`

test('undoing the only row of a day leaves the caret on its +', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await page.locator('.sidebar-item-label', { hasText: 'Notebook' }).first().click()
    const meeting = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Meeting with Clara$/ }) }).first()
    await meeting.locator('.outline-item-bullet').first().click()
    await meeting.locator('.outline-item-row[data-property-value-id] .outline-item-bullet').first().dblclick()
    const add = page.locator('.outline-item-add-row')
    await expect(add).toHaveCount(1)

    await add.click()
    await page.waitForTimeout(400)
    await page.keyboard.type('x')
    await page.waitForTimeout(400)
    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForTimeout(400)
    await page.keyboard.press('ControlOrMeta+z')
    // The keeper acts 60 ms after focus is lost.
    await page.waitForTimeout(400)

    const active = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null
      return { add: a?.classList.contains('outline-item-add-row') ?? false, text: a?.textContent ?? '' }
    })
    expect(active).toEqual({ add: true, text: '' })

    // It is the + of an empty outline: a key typed there starts a row.
    await page.keyboard.type('y')
    await expect(page.locator('.block-editor-input:focus')).toHaveText('y')
  } finally {
    await ws.close()
  }
})

// A date property's value is a link to its day, as a date mention is
// (docs/plans/clones-pills-links.md, decision 6). It used to open into the
// whole day under its bullet, the way a clone does.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const MEETING = 'dv000000-0000-4000-a000-000000000001'
const WHEN = 'dv000000-0000-4000-a000-000000000002'
const DAY = 'dv000000-0000-4000-a000-000000000003'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Meeting
${drawer(MEETING, `:when: [[id:${DAY}][2026-09-24]]\n`)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
**** September
***** 24
${drawer(DAY)}****** breakfast with Ana
** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** when
${drawer(WHEN, ':TYPE: date\n:MULTI: false\n')}`

test('a date value is a link: nothing opens under it, and its link opens the day', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const meeting = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Meeting$/ }) }).first()
    await meeting.locator('.outline-item-bullet').first().click()
    const value = meeting.locator('.outline-item-row[data-property-value-id]').first()
    await expect(value.locator('.date-property-cell .inline-link')).toHaveText('Thursday, 24 September')

    // A press on its bullet opens nothing.
    await value.locator('.outline-item-bullet').click()
    await page.waitForTimeout(500)
    await expect(meeting.getByText('breakfast with Ana')).toHaveCount(0)

    // Its link opens the day.
    await value.locator('.date-property-cell .inline-link').click()
    await expect(page.getByText('breakfast with Ana')).toBeVisible()
  } finally {
    await ws.close()
  }
})

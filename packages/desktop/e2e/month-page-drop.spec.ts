// Only a day holds rows: on a month's page the days are its rows, and a row
// dragged out of a day to the days' own depth would land under the month, a
// heading that is no day (filed 2026-10-16). The drag refuses it, as it
// refuses a drop under Calendar itself in the continuous calendar (VZ2).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launchWith, workspaceText } from './workspace.js'
import { awayFromMidnight } from '../test-support/away-from-midnight.js'
import { present } from '@aleph/shared'

// A run that crosses midnight between the runner's clock and the app's would
// name two days: the spec waits out the minutes around midnight first
// (test-support/away-from-midnight.ts, docs/test-audit.md, EB6).
await awayFromMidnight()

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pad = (n: number) => String(n).padStart(2, '0')

// Two days of one month, whatever today is: the 10th and the 12th.
const now = new Date()
const y = now.getFullYear()
const m = now.getMonth() + 1
const day = (d: number) => `${y}-${pad(m)}-${pad(d)} ${String(DAYS[new Date(y, m - 1, d).getDay()])}`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** a home row
** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** ${y}
**** ${y}-${pad(m)} ${String(MONTHS[m - 1])}
***** ${day(10)}
****** tenth one
****** tenth two
***** ${day(12)}
****** twelfth one
`

test('on a month’s page a row dragged between two days stays in its day', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // The month's page, from today's crumbs.
    await page.locator('.breadcrumb-bar .crumb', { hasText: present(MONTHS[m - 1]) }).first().click()
    await expect(page.locator('.section-title')).toHaveText(`${String(MONTHS[m - 1])} ${y}`)
    const dayRow = (d: number) => page.locator(`.outline-item-row:has(.calendar-label)`, { hasText: new RegExp(`, ${d} `) }).first()
    await dayRow(10).locator('.outline-item-bullet').first().click()
    const rowOf = (text: string) => page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: text }) }).first()
    await expect(rowOf('tenth two')).toBeVisible()

    // To the days' depth, below the 12th: the drop is refused.
    const bullet = present(await rowOf('tenth two').locator('.outline-item-bullet').first().boundingBox())
    const target = present(await dayRow(12).boundingBox())
    const dayBullet = present(await dayRow(12).locator('.outline-item-bullet').first().boundingBox())
    await page.mouse.move(bullet.x + bullet.width / 2, bullet.y + bullet.height / 2)
    await page.mouse.down()
    await page.mouse.move(dayBullet.x + dayBullet.width / 2, target.y + target.height - 2, { steps: 10 })
    await expect(page.locator('.outliner-dnd-indicator.is-invalid')).toHaveCount(1)
    await page.mouse.up()
    await page.waitForTimeout(1500)
    const text = workspaceText(ws.dir)
    const tenth = text.indexOf(`***** ${day(10)}`)
    const twelfth = text.indexOf(`***** ${day(12)}`)
    const row = text.indexOf('****** tenth two')
    expect(row).toBeGreaterThan(tenth)
    expect(row).toBeLessThan(twelfth)
    expect(text).not.toMatch(/^\*{5} tenth two$/mu)
  } finally {
    await ws.close()
  }
})

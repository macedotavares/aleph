// A search clause's date takes the Date value's picker (2026-10-12): a time
// beside the day where the clause compares with a moment, none for "on";
// and the live Today and Now, from buttons in the picker or the bare words
// typed, where the quick picks used to be. A day picked stays put. A search
// node's clause also takes This day (#1587).

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchOn, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { choose } from './dropdowns.js'

// The app's clock starts on a day of the fixture's year, so its dates read without one (docs/plans/app-clock.md).
const NOW = '2026-10-22T10:00:00'
const launch = launchOn(NOW)

const SEARCH = 'cd000000-0000-4000-a000-000000000001'
const QUERY = JSON.stringify({
  filter: {
    kind: 'all',
    children: [
      { kind: 'property', key: 'due', op: 'lt', values: [{ type: 'date', raw: '2026-10-20' }] },
      { kind: 'time', field: 'edited', op: 'after', date: '2026-10-01' },
    ],
  },
})
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Clauses
${drawer(SEARCH, `:KIND: search\n:QUERY: ${QUERY}\n`)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** due
${drawer('cd000000-0000-4000-a000-000000000020', ':TYPE: date\n:MULTI: false\n')}`

const queryOf = (ws: Workspace) => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${SEARCH}`)
  return text.slice(at, text.indexOf(':END:', at))
}

async function openPicker(page: Page, clause: Locator): Promise<Locator> {
  await clause.locator('.date-property-trigger').click()
  const picker = page.locator('.calendar-date-picker')
  await expect(picker).toBeVisible()
  return picker
}

test("a Date field's clause takes a time, and the live Today and Now, from the picker", async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-bullet`).first().dblclick()
    const clause = page.locator('.search-clause-row').nth(0)
    const chip = clause.locator('.search-clause-chip')
    await expect(chip).toHaveText('Tuesday, 20 October')

    // A time beside the day.
    let picker = await openPicker(page, clause)
    await expect(picker.locator('.date-value-picker-live')).toHaveText(['Today', 'Now', 'This day'])
    await picker.locator('.date-value-picker-time').fill('14:00')
    await picker.locator('.date-value-picker-time').press('Enter')
    await expect(chip).toHaveText('Tuesday, 20 October, 14:00')
    await expect.poll(() => queryOf(ws)).toContain('"raw":"2026-10-20T14:00"')

    // Now, the moment the search runs.
    picker = await openPicker(page, clause)
    await picker.locator('.date-value-picker-live', { hasText: 'Now' }).click()
    await expect(chip).toHaveText('now')
    await expect.poll(() => queryOf(ws)).toContain('"dateConstant":"now"')

    // Today, typed in words: the live day, said so before it is taken.
    picker = await openPicker(page, clause)
    await picker.getByLabel('Type a date').fill('hoje')
    await expect(picker.locator('.date-value-picker-guess')).toHaveText('Today, whichever day it is')
    await picker.getByLabel('Type a date').press('Enter')
    await expect(chip).toHaveText('today')
    await expect.poll(() => queryOf(ws)).toContain('"dateConstant":"today"')

    // A day picked on the grid stays put.
    picker = await openPicker(page, clause)
    await picker.locator('.calendar-date-picker-cell', { has: page.locator('.calendar-date-picker-cell-num', { hasText: /^15$/ }) }).first().click()
    await picker.locator('.date-value-picker-done').click()
    await expect(chip).toHaveText(/15 /)
    await expect.poll(() => queryOf(ws)).not.toContain('"dateConstant"')
  } finally {
    await ws.close()
  }
})

test('Created, Edited and Done: a time for before and after, none for "on", and Today with "on" alone', async () => {
  const ws = await launch(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator(`.outline-item-row[data-row-block-id="${SEARCH}"] .outline-item-bullet`).first().dblclick()
    const clause = page.locator('.search-clause-row').nth(1)
    const chip = clause.locator('.search-clause-chip')
    await expect(chip).toHaveText('Thursday, 1 October')

    let picker = await openPicker(page, clause)
    // Before and after take This day alone (#1587): a day on a page can be past.
    await expect(picker.locator('.date-value-picker-live')).toHaveText(['This day'])
    await picker.locator('.date-value-picker-time').fill('09:30')
    await picker.locator('.date-value-picker-time').press('Enter')
    await expect(chip).toHaveText('Thursday, 1 October, 09:30')
    await expect.poll(() => queryOf(ws)).toContain('"date":"2026-10-01T09:30"')

    // "On" is the whole day: the time goes, and the picker offers none.
    await choose(clause.locator('.search-clause-op-select').nth(1), 'on')
    await expect(chip).toHaveText('Thursday, 1 October')
    await expect.poll(() => queryOf(ws)).toContain('"op":"on","date":"2026-10-01"')
    picker = await openPicker(page, clause)
    await expect(picker.locator('.date-value-picker-time')).toHaveCount(0)
    await expect(picker.locator('.date-value-picker-live')).toHaveText(['Today', 'This day'])
  } finally {
    await ws.close()
  }
})

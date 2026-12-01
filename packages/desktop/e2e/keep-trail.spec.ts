// A kept trail (TQ3, docs/plans/trail-queries.md): Keep on a result of
// Connect…, in the helper pane (TQ5), keeps it as a trail on today's day,
// writing the rows the result showed, its button reading Kept, which opens
// the trail in the main view; Dismiss, beside Keep on the result's line,
// asks again without that path. The trail's page holds the path as its rows
// and, under them, Answer again: the kept
// path's line reads "· kept", another's Keep replaces the rows, and one
// Undo puts the old path back. The file holds the trail as the plan writes
// it.

import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'

const STAMP = '[2026-10-20 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `kt000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const MEET = id(1)
const CAROL = id(2)
const DUARTE = id(3)
const LUNCH = id(4)

// Carolina and Duarte are the participantes of Kickoff Aurora, and a row
// about a lunch mentions both: two ways between them.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Kickoff Aurora
${drawer(MEET, `:participantes: [[id:${CAROL}][Carolina Pires]]\n:participantes+: [[id:${DUARTE}][Duarte Vaz]]\n`)}*** Carolina Pires
${drawer(CAROL)}*** Duarte Vaz
${drawer(DUARTE)}*** Lunch with [[id:${CAROL}][Carolina Pires]] and [[id:${DUARTE}][Duarte Vaz]]
${drawer(LUNCH)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** participantes
${drawer(id(10), ':TYPE: free\n:VALUES: nodes\n:INVERSE: Reuniões\n')}`

function rowOf(page: Page, title: string) {
  return page
    .locator('.outline-item-row', { has: page.locator('.block-editor-input, .pill-widget', { hasText: new RegExp(`^${title}$`) }) })
    .first()
}

async function connect(page: Page, from: string, to: string) {
  await rowOf(page, from).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Connect…' }).click()
  await expect(page.locator('.helper-pane')).toBeVisible()
  await expect(page.locator('.picker-search')).toBeFocused()
  await page.keyboard.type(to)
  await expect(page.locator('.picker-item .suggestion-row-title').first()).toHaveText(to)
  await page.keyboard.press('Enter')
  await expect(page.locator('.helper-pane .connect-question')).toHaveText(`${from} → ${to}`)
}

/** A result in the helper pane by the stop in its middle, its link in a row. */
const resultThrough = (page: Page, stop: string) =>
  page.locator('.helper-pane .connect-result', { has: page.locator(`.inline-link[data-link-id="${stop}"]`) })

/** A row's text as read, without the zero-width marks a pill leaves. */
const plain = (texts: string[]) => texts.map((t) => t.replace(/\u200b/g, '').trim())

/** The main view's rows that read a hop: a trail's own. */
const trailRowsIn = (page: Page) =>
  page.locator('.app-main:not(.app-main--side) .outline-item-row .block-editor-input').filter({ hasText: / → / })

const file = (ws: Workspace) => workspaceText(ws.dir)

test('Keep keeps a path as a trail on today\'s day, and Dismiss beside it asks again without that path', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await connect(page, 'Carolina Pires', 'Duarte Vaz')
    await expect(page.locator('.helper-pane .connect-result')).toHaveCount(2)
    const byMeeting = resultThrough(page, MEET)
    const byLunch = resultThrough(page, LUNCH)
    const shown = plain(await byMeeting.locator('.block-editor-input').allTextContents())

    // Keep and Dismiss, at the right of the result's line, once; the stops'
    // rows carry no button. Keep keeps it, and the page stays.
    await expect(byMeeting.locator('.connect-result-action')).toHaveText(['Keep', 'Dismiss'])
    await expect(page.locator('.connect-result .references-entry .references-entry-link-button')).toHaveCount(0)
    await byMeeting.locator('.connect-result-action', { hasText: 'Keep' }).click()
    await expect(page.locator('.toast')).toContainText('Kept as a trail on today’s page')
    await expect(byMeeting.locator('.connect-result-action')).toHaveText(['Kept'])
    await expect(byLunch.locator('.connect-result-action')).toHaveText(['Keep', 'Dismiss'])
    // Keep wrote the rows the result shows: only the button changed.
    expect(plain(await byMeeting.locator('.block-editor-input').allTextContents())).toEqual(shown)

    // The file holds the trail: its question in the drawer, a row per stop.
    await expect.poll(() => file(ws), { timeout: 10_000 }).toContain(
      `:KIND: trail\n:FROM: [[id:${CAROL}][Carolina Pires]]\n:TO: [[id:${DUARTE}][Duarte Vaz]]\n:END:\n`,
    )
    expect(file(ws)).toMatch(/\* Carolina Pires → Duarte Vaz\n/)
    expect(file(ws)).toContain(`* Reuniões → [[id:${MEET}][Kickoff Aurora]]\n`)

    // Dismiss takes the lunch's path out; the kept one stays, still Kept.
    const dismiss = byLunch.locator('.connect-result-action', { hasText: 'Dismiss' })
    await expect(dismiss).toHaveAttribute('title', 'Ask again without this path')
    await dismiss.click()
    await expect(page.locator('.helper-pane .connect-result')).toHaveCount(1)
    await expect(resultThrough(page, MEET).locator('.connect-result-action')).toHaveText(['Kept'])

    // Kept opens the trail: its rows are the path.
    await resultThrough(page, MEET).locator('.connect-result-action').click()
    await expect(page.locator('.hoist-title')).toHaveText(['Carolina Pires → Duarte Vaz'])
    // Answer again is folded, so the main view's rows with a hop are the
    // trail's own, the rows the result showed.
    await expect(trailRowsIn(page)).toHaveText([/from → .*Carolina Pires/, /Reuniões → .*Kickoff Aurora/, /participantes → .*Duarte Vaz/])
    expect(plain(await trailRowsIn(page).allTextContents())).toEqual(shown)
  } finally {
    await ws.close()
  }
})

test('Answer again on a trail\'s page marks the kept path, and its Keep replaces the rows in one undo step', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await connect(page, 'Carolina Pires', 'Duarte Vaz')
    await resultThrough(page, MEET).locator('.connect-result-action', { hasText: 'Keep' }).click()
    await expect(resultThrough(page, MEET).locator('.connect-result-action')).toHaveText(['Kept'])
    await resultThrough(page, MEET).locator('.connect-result-action').click()
    await expect(page.locator('.hoist-title')).toHaveText(['Carolina Pires → Duarte Vaz'])

    // Folded until opened; opening it asks.
    const again = page.locator('.trail-again-section')
    await expect(again.locator('.disclosure-toggle-label')).toHaveText('Answer again')
    await expect(again.locator('.connect-result')).toHaveCount(0)
    await again.locator('.disclosure-toggle').first().click()
    await expect(again.locator('.connect-result')).toHaveCount(2)
    const kept = again.locator('.connect-result', { has: page.locator(`.inline-link[data-link-id="${MEET}"]`) })
    const other = again.locator('.connect-result', { has: page.locator(`.inline-link[data-link-id="${LUNCH}"]`) })
    await expect(kept.locator('.disclosure-toggle-label').first()).toHaveText('3 stops · kept')
    await expect(kept.locator('.connect-result-action')).toHaveCount(0)
    await expect(other.locator('.disclosure-toggle-label').first()).toHaveText('3 stops')
    await expect(other.locator('.connect-result-action')).toHaveText(['Keep', 'Dismiss'])

    // Keep replaces the trail's rows with the lunch's path.
    await other.locator('.connect-result-action', { hasText: 'Keep' }).click()
    await expect.poll(() => file(ws), { timeout: 10_000 }).toContain(`* mentioned in → [[id:${LUNCH}]`)
    await expect(other.locator('.disclosure-toggle-label').first()).toHaveText('3 stops · kept')
    await expect(kept.locator('.connect-result-action')).toHaveText(['Keep', 'Dismiss'])

    // One Undo puts the meeting's path back.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => file(ws), { timeout: 10_000 }).toContain(`* Reuniões → [[id:${MEET}][Kickoff Aurora]]\n`)
    expect(file(ws)).not.toContain(`mentioned in → [[id:${LUNCH}]`)
    await expect(kept.locator('.disclosure-toggle-label').first()).toHaveText('3 stops · kept')
  } finally {
    await ws.close()
  }
})

test('with every path dismissed, the page says no other joins them', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await connect(page, 'Carolina Pires', 'Duarte Vaz')
    await expect(page.locator('.helper-pane .connect-result')).toHaveCount(2)
    await resultThrough(page, LUNCH).locator('.connect-result-action', { hasText: 'Dismiss' }).click()
    await expect(page.locator('.helper-pane .connect-result')).toHaveCount(1)
    await resultThrough(page, MEET).locator('.connect-result-action', { hasText: 'Dismiss' }).click()
    await expect(page.locator('.helper-pane .connect-result')).toHaveCount(0)
    await expect(page.locator('.helper-pane .connect-note')).toHaveText('No other path joins them within 6 hops.')
  } finally {
    await ws.close()
  }
})

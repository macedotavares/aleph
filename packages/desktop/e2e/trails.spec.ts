// Trails (TR1, docs/plans/trails.md), in the packaged app.
//
// A trail is a row of kind `trail` whose children are its stops. "Turn into
// trail" makes one, with every tag set to join new trails. A stop hoisted
// from the trail's page shows a bar under its path: previous, the trail's
// name and the stop's place, and next, or on a side trail's last stop the
// way back. Cmd+Opt+↑ and ↓ step too. On any stop's page, References shows
// the trail with the stop's place, and that chip opens it on the trail.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const FUNNEL = 'tw000000-0000-4000-a000-000000000001'
const INTERVIEW = 'tw000000-0000-4000-a000-000000000002'
const HABIT = 'tw000000-0000-4000-a000-000000000003'
const READING = 'tw000000-0000-4000-a000-000000000004'
const ASIDE = 'tw000000-0000-4000-a000-000000000005'
const CLAIM = 'tw000000-0000-4000-a000-000000000006'
const FINDER = 'tw000000-0000-4000-a000-000000000007'
const TEMPLATE = 'tw000000-0000-4000-a000-000000000008'

// "Reading" is a plain row holding three nodes placed elsewhere, a comment
// of its own, and a side trail "Aside" with one stop.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Funnel
${drawer(FUNNEL)}*** Interview
${drawer(INTERVIEW)}*** Habit
${drawer(HABIT)}*** Reading
${drawer(READING)}**** [[id:${FUNNEL}][Funnel]]
**** [[id:${INTERVIEW}][Interview]]
**** They disagree.
**** Aside
${drawer(ASIDE, ':KIND: trail\n')}***** Side stop
**** [[id:${HABIT}][Habit]]
*** Trails
${drawer(FINDER, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"block-kind","is":"trail"}]}}\n')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** claim
${drawer(CLAIM, ':TRAILS: on\n')}`

const org = (dir: string) => readFileSync(join(dir, 'workspace.org'), 'utf8')
const bar = (page: Page) => page.locator('.trail-bar')
// The incoming title: the page's own, after the one a hoist flies out.
const title = (page: Page) => page.locator('.hoist-title').last()
const rowOf = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()

async function hoist(page: Page, id: string) {
  await rowOf(page, id).locator('.outline-item-bullet').first().dblclick()
}

test('the menu turns a row into a trail with the tags that join, in one undo step', async () => {
  const ws = await launchWith(ORG)
  const page = ws.page
  try {
    await gotoSection(page, 'Home')
    await rowOf(page, READING).locator('.block-editor-input').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Turn into trail' }).click()
    await expect(rowOf(page, READING).locator('.block-tag', { hasText: 'claim' })).toBeVisible()
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Reading +:claim:\n:PROPERTIES:\n:ID: [^\n]+\n:CREATED: [^\n]+\n:UPDATED: [^\n]+\n:KIND: trail\n/)

    await page.keyboard.press('Meta+z')
    await expect(rowOf(page, READING).locator('.block-tag')).toHaveCount(0)
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Reading\n:PROPERTIES:\n:ID: [^\n]+\n:CREATED: [^\n]+\n:UPDATED: [^\n]+\n:END:\n/)

    // A trail offers the way back; a search node offers no trail.
    await page.keyboard.press('Meta+Shift+z')
    await expect(rowOf(page, READING).locator('.block-tag', { hasText: 'claim' })).toBeVisible()
    await rowOf(page, READING).locator('.block-editor-input').click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Turn into plain block' })).toBeVisible()
    await expect(page.locator('.block-context-menu-item', { hasText: 'Turn into trail' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    // The Kind clause finds it.
    await hoist(page, FINDER)
    await expect(rowOf(page, READING)).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('a stop hoisted from its trail is walked to the end and back, by the bar and by the keys', async () => {
  const ws = await launchWith(ORG.replace(`${drawer(READING)}`, drawer(READING, ':KIND: trail\n')))
  const page = ws.page
  try {
    await gotoSection(page, 'Home')
    await hoist(page, READING)
    await expect(title(page)).toHaveText('Reading')
    await expect(bar(page)).toHaveCount(0)

    await hoist(page, FUNNEL)
    await expect(title(page)).toHaveText('Funnel')
    await expect(bar(page)).toContainText('Reading')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('1 of 5')
    await expect(bar(page).getByRole('button', { name: 'Previous' })).toBeDisabled()

    await bar(page).getByRole('button', { name: 'Next' }).click()
    await expect(title(page)).toHaveText('Interview')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('2 of 5')

    // The trail's own row is a stop like the rest.
    await page.keyboard.press('Meta+Alt+ArrowDown')
    await expect(title(page)).toHaveText('They disagree.')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('3 of 5')

    await page.keyboard.press('Meta+Alt+ArrowDown')
    await expect(title(page)).toHaveText('Aside')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('4 of 5')

    // A side trail is a branch: Next goes on along the main trail, and a
    // stop hoisted from it enters it, with its own bar. At its end, the way
    // back goes on to the stop after it.
    await expect(bar(page).getByRole('button', { name: 'Next' })).toBeEnabled()
    await page.locator('.outline-item-row', { hasText: 'Side stop' }).first().locator('.outline-item-bullet').first().dblclick()
    await expect(title(page)).toHaveText('Side stop')
    await expect(bar(page)).toContainText('Aside')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('1 of 1')
    await bar(page).getByRole('button', { name: 'Back to Reading' }).click()
    await expect(title(page)).toHaveText('Habit')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('5 of 5')
    await expect(bar(page).getByRole('button', { name: 'Next' })).toBeDisabled()

    await page.keyboard.press('Meta+Alt+ArrowUp')
    await expect(title(page)).toHaveText('Aside')
    await bar(page).getByRole('button', { name: 'Previous' }).click()
    await expect(title(page)).toHaveText('They disagree.')

    // Back retraces the steps, the trail with them.
    await page.keyboard.press('Meta+[')
    await expect(title(page)).toHaveText('Aside')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('4 of 5')

    // The trail's name opens the trail.
    await bar(page).locator('.trail-bar-name').click()
    await expect(title(page)).toHaveText('Reading')
    await expect(bar(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a stop\'s References show the trail with its place, which opens it there', async () => {
  const ws = await launchWith(ORG.replace(`${drawer(READING)}`, drawer(READING, ':KIND: trail\n')))
  const page = ws.page
  try {
    await gotoSection(page, 'Home')
    await hoist(page, INTERVIEW)
    await expect(title(page)).toHaveText('Interview')
    await expect(bar(page)).toHaveCount(0)

    const junction = page.locator('.references-subsection', { hasText: 'Cloned in' }).locator('.trail-junction-chip')
    await expect(junction).toHaveText('2 of 5')
    await junction.click()
    await expect(title(page)).toHaveText('Interview')
    await expect(bar(page)).toContainText('Reading')
    await expect(bar(page).locator('.trail-bar-place')).toHaveText('2 of 5')
  } finally {
    await ws.close()
  }
})

test('Settings › Trails picks the trail tag, which goes on the trails there are with no Template rows, in one undo step', async () => {
  const org0 = ORG
    .replace(`${drawer(READING)}`, drawer(READING, ':KIND: trail\n'))
    .replace(`${drawer(CLAIM, ':TRAILS: on\n')}`, `${drawer(CLAIM)}**** Template\n${drawer(TEMPLATE, ':KIND: template\n')}***** Checklist\n`)
  const ws = await launchWith(org0)
  const page = ws.page
  try {
    await gotoSection(page, 'Home')
    // No tag's own settings carry it any more.
    await page.keyboard.press('Meta+,')
    await expect(page.locator('.settings-pane')).toBeVisible()
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Trails' }).click()
    const button = page.locator('.settings-default-tag')
    await expect(button).toHaveText('None')

    await button.click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.locator('.picker-item', { hasText: '#claim' }).click()
    await expect(button.locator('.block-tag')).toHaveText(/claim/)
    await expect.poll(() => org(ws.dir)).toContain(':TRAILS: on\n')
    // The trail there was takes the tag, and none of its Template's rows.
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Reading +:claim:\n/)
    const reading = org(ws.dir).split('*** Reading')[1]!.split('\n*** ')[0]!
    expect(reading).not.toContain('Checklist')

    // A new tag, typed: it replaces claim, which stays on the trail.
    await button.click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('Leituras')
    await page.locator('.picker-item', { hasText: 'Create #leituras' }).click()
    await expect(button.locator('.block-tag')).toHaveText(/leituras/)
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Reading +:claim:leituras:\n/)
    expect(org(ws.dir).match(/:TRAILS: on/g)).toHaveLength(1)

    // Escape closes a picker the pane opened, and then the pane.
    await button.click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('.picker-search')).toHaveCount(0)
    await expect(page.locator('.settings-pane')).toBeVisible()

    // One undo in the outline takes the choice and its tag back.
    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-pane')).not.toBeVisible()
    await page.keyboard.press('Meta+z')
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* Reading +:claim:\n/)
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Trails' }).click()
    await expect(page.locator('.settings-default-tag .block-tag')).toHaveText(/claim/)
  } finally {
    await ws.close()
  }
})

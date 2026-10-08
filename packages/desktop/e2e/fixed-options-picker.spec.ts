// The picker a property with fixed options gets (Part 1, Stage 3,
// docs/plans/select-property-picker.md). A fixed property keeps only a pick:
// typing filters its options, a new name can be added to them, and nothing
// else is saved.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, openFieldFromTray, VALUE_EDITING, type Workspace } from './workspace.js'

const org = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')

/** Draft's drawer, where its property values are written. */
const draftDrawer = (ws: Workspace) => org(ws).split('*** Draft')[1]?.split(':END:')[0] ?? ''

/**
 * The option headings in `stage`'s Options container, in order, at whatever
 * depth the file puts them (a save moves Properties under Schema).
 */
function optionsOf(ws: Workspace): string[] {
  const lines = org(ws).split('\n')
  const at = lines.findIndex((l) => /^\*+ Options$/.test(l))
  if (at === -1) return []
  const depth = lines[at]!.indexOf(' ')
  const out: string[] = []
  for (const line of lines.slice(at + 1)) {
    const m = /^(\*+) (.*)$/.exec(line)
    if (!m) continue
    if (m[1]!.length <= depth) break
    if (m[1]!.length === depth + 1) out.push(m[2]!)
  }
  return out
}

const STAGES = ['Backlog', 'Todo', 'Doing']

async function openDraft(page: Page) {
  await gotoSection(page, 'Library')
  await page.waitForTimeout(500)
  await page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: /^Draft$/ }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await page.waitForTimeout(600)
  // `stage` is empty and optional, so it waits in the tray until opened.
  await openFieldFromTray(page, 'Stage')
}

const stageRow = (page: Page) =>
  page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^stage$/ }) })
    .first()

/** The pill a pick shows in `stage`'s cell. */
const stagePill = (page: Page) => stageRow(page).locator('.property-field-values .clone-pill')

async function startValue(page: Page) {
  await stageRow(page).locator('.outline-item-add-row').first().click()
  await page.waitForTimeout(500)
}

const popup = (page: Page) => page.locator('.mention-autocomplete').first()

/** Click somewhere that takes the caret out of the cell. */
const leave = (page: Page) => page.locator('.section-title').click()

async function withDraft(fn: (ws: Workspace) => Promise<void>) {
  const ws = await launchWith(VALUE_EDITING)
  try {
    await openDraft(ws.page)
    await fn(ws)
  } finally {
    await ws.close()
  }
}

test('typing filters the options, and Enter picks the first match', async () => {
  await withDraft(async (ws) => {
    const { page } = ws
    await startValue(page)
    await page.keyboard.type('doi')
    await expect(popup(page)).toBeVisible()
    await expect(popup(page).locator('.mention-autocomplete-item')).toHaveText(['Doing'])
    await page.keyboard.press('Enter')
    await expect(stagePill(page)).toHaveText('Doing')
    await expect.poll(() => draftDrawer(ws)).toMatch(/:stage: \[\[id:[^\]]+\]\[Doing\]\]/)
    expect(optionsOf(ws)).toEqual(STAGES)
  })
})

test('a new name is offered last; choosing it adds the option and picks it, and undo takes both back', async () => {
  await withDraft(async (ws) => {
    const { page } = ws
    await startValue(page)
    await page.keyboard.type('Blocked')
    await expect(popup(page).locator('.mention-autocomplete-create')).toHaveText('+ Add "Blocked" to options')
    await page.keyboard.press('Enter')
    await expect(stagePill(page)).toHaveText('Blocked')
    await expect.poll(() => optionsOf(ws)).toEqual([...STAGES, 'Blocked'])
    await expect.poll(() => draftDrawer(ws)).toMatch(/\]\[Blocked\]\]/)

    await page.keyboard.press('Meta+z')
    await expect.poll(() => optionsOf(ws)).toEqual(STAGES)
    await expect.poll(() => draftDrawer(ws)).not.toContain('Blocked')
  })
})

test('leaving the cell keeps only a pick: an option typed out is picked, other text is dropped', async () => {
  await withDraft(async (ws) => {
    const { page } = ws
    await startValue(page)
    await page.keyboard.type('Nope')
    await leave(page)
    await page.waitForTimeout(800)
    await expect(stageRow(page).locator('.property-field-values .outline-item-row[data-property-value-id]')).toHaveCount(0)
    await expect.poll(() => draftDrawer(ws)).not.toContain(':stage:')

    await startValue(page)
    await page.keyboard.type('todo')
    await leave(page)
    await expect(stagePill(page)).toHaveText('Todo')
    await expect.poll(() => draftDrawer(ws)).toMatch(/\]\[Todo\]\]/)
    expect(optionsOf(ws)).toEqual(STAGES)
  })
})

test('typing on a pick replaces it: left alone it comes back, and another pick swaps it', async () => {
  await withDraft(async (ws) => {
    const { page } = ws
    await startValue(page)
    await page.keyboard.type('todo')
    await page.keyboard.press('Enter')
    await expect(stagePill(page)).toHaveText('Todo')

    // A character on the pill starts over, with the list open.
    await stagePill(page).click()
    await page.keyboard.type('D')
    await expect(popup(page)).toBeVisible()
    await leave(page)
    await expect(stagePill(page)).toHaveText('Todo')
    await page.waitForTimeout(1200)
    expect(draftDrawer(ws)).toMatch(/:stage: \[\[id:[^\]]+\]\[Todo\]\]\n/)

    await stagePill(page).click()
    await page.keyboard.type('Doi')
    // The list shows before Enter, as it does for someone watching it.
    await expect(popup(page).locator('.mention-autocomplete-item')).toHaveText(['Doing'])
    await page.keyboard.press('Enter')
    await expect(stagePill(page)).toHaveText('Doing')
    await expect.poll(() => draftDrawer(ws)).toMatch(/:stage: \[\[id:[^\]]+\]\[Doing\]\]\n/)
    expect(optionsOf(ws)).toEqual(STAGES)
  })
})

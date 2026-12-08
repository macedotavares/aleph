// Rows on the clipboard (docs/plans/rows-on-the-clipboard.md): copy, cut and
// paste of rows with their structure, a paste of text with depth, Duplicate,
// the second Cmd+A, Paste as Clones, and each one undone in one step.
//
// Playwright's Meta+A goes straight to the browser's select-all, past the
// Edit menu, so Select All and Paste as Clones are clicked in the menu, as
// the OS does with their keys.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import type { ElectronApplication, Page } from 'playwright'
import { withoutPropertyDrawers } from '../test-support/org-text.js'

const STAMP = '[2026-10-07 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const MEETING = 'ce000000-0000-4000-a000-000000000001'
const BUDGET = 'ce000000-0000-4000-a000-000000000002'
const ANDRE = 'ce000000-0000-4000-a000-000000000003'
const PLANS = 'ce000000-0000-4000-a000-000000000004'
const NOTE = 'ce000000-0000-4000-a000-000000000006'

// The main outline opens with every row closed: Meeting shows, its child
// doesn't, until its bullet opens it.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Meeting
${drawer(MEETING)}**** Agreed on budget
${drawer(BUDGET)}*** Bruno
${drawer(ANDRE)}*** Plans
${drawer(PLANS)}*** see [[id:${MEETING}][Meeting]]
${drawer(NOTE)}`

const TOP = ['Meeting', 'Bruno', 'Plans', 'see Meeting']

const fileText = (dir: string) => workspaceText(dir)
const org = (dir: string) => withoutPropertyDrawers(fileText(dir))

const row = (page: Page, title: string) =>
  page
    .locator('.outline-item-row[data-row-key]', {
      // A row ending in a pill keeps a zero-width caret anchor after it.
      has: page.locator('.block-editor-input', { hasText: new RegExp(`^${title}\u200b*$`) }),
    })
    .first()
const text = (page: Page, title: string) => row(page, title).locator('.block-editor-input').first()

const rows = (page: Page) =>
  page.locator('.outline-item-row .block-editor-input').evaluateAll(els => els.map(el => (el.textContent ?? '').replace(/\u200b/g, '')))

/** A menu item's click, as the OS sends it for the item's key. */
async function clickMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, l) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === l) return item
        const inner = item.submenu ? find(item.submenu.items) : undefined
        if (inner) return inner
      }
      return undefined
    }
    const item = find(Menu.getApplicationMenu()?.items ?? [])
    if (!item) throw new Error(`no menu item ${l}`)
    item.click()
  }, label)
}

async function selectRow(page: Page, title: string): Promise<void> {
  await text(page, title).click({ modifiers: ['ControlOrMeta'] })
  await expect(row(page, title)).toHaveClass(/is-selected/)
}

test('copied rows paste as copies with their children, after the row the caret is in', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await selectRow(page, 'Meeting')
    await page.keyboard.press('ControlOrMeta+c')
    await expect
      .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
      .toBe('* Meeting\n** Agreed on budget\n')
    // Rich apps take the HTML list.
    expect(await page.evaluate(async () => (await navigator.clipboard.read())[0]?.types ?? [])).toContain('text/html')

    await page.keyboard.press('Escape')
    await text(page, 'Plans').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('ControlOrMeta+v')
    // The copy comes in closed, as Meeting was.
    await expect.poll(() => rows(page)).toEqual(['Meeting', 'Bruno', 'Plans', 'Meeting', 'see Meeting'])
    await expect.poll(() => org(ws.dir)).toContain('*** Plans\n*** Meeting\n**** Agreed on budget\n')
    // Copies: the file holds Meeting's ID once, and a second Meeting heading.
    expect(fileText(ws.dir).split(`:ID: ${MEETING}`).length - 1).toBe(1)

    // One undo takes the paste back.
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => rows(page)).toEqual(TOP)
  } finally {
    await ws.close()
  }
})

test('a cut row pastes back with its ID, and a mention of it still resolves', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await selectRow(page, 'Meeting')
    await page.keyboard.press('ControlOrMeta+x')
    await expect.poll(() => rows(page)).toEqual(['Bruno', 'Plans', 'see Meeting'])

    await text(page, 'Plans').click()
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => rows(page)).toEqual(['Bruno', 'Plans', 'Meeting', 'see Meeting'])
    await expect.poll(() => org(ws.dir)).toContain('*** Plans\n*** Meeting\n**** Agreed on budget\n')
    // The same block, so the mention still names it.
    expect(fileText(ws.dir)).toContain(`:ID: ${MEETING}`)
    await expect(text(page, 'see Meeting').locator('.inline-link')).toHaveText('Meeting')
  } finally {
    await ws.close()
  }
})

test('indented text pasted into an empty row lands as rows with depth, open, and keeps it after a reopen', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-add-row').last().click()
    await page.locator('.block-editor-input:focus').waitFor()
    await app.evaluate(({ clipboard }) => clipboard.writeText('Trip\n  - pack\n    - passport\n  - book'))
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => rows(page)).toEqual([...TOP, 'Trip', 'pack', 'passport', 'book'])
    await expect.poll(() => org(ws.dir)).toContain('*** Trip\n**** pack\n***** passport\n**** book\n')
    await page.keyboard.press('Escape')
    const reopened = await ws.reopen()
    await gotoSection(reopened, 'Notebook')
    await expect.poll(() => rows(reopened)).toContain('Trip')
    expect(org(ws.dir)).toContain('*** Trip\n**** pack\n***** passport\n**** book\n')
  } finally {
    await ws.close()
  }
})

test('Cmd+D duplicates the row right after it, and one undo takes the copy back', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await text(page, 'Bruno').click()
    await page.keyboard.press('ControlOrMeta+d')
    await expect.poll(() => rows(page)).toEqual(['Meeting', 'Bruno', 'Bruno', 'Plans', 'see Meeting'])
    await expect(page.locator('.block-editor-input:focus')).toHaveText('Bruno')
    await expect.poll(() => org(ws.dir)).toContain('*** Bruno\n*** Bruno\n')
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => rows(page)).toEqual(TOP)
  } finally {
    await ws.close()
  }
})

test('the row menu duplicates a selection', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await selectRow(page, 'Bruno')
    await text(page, 'Plans').click({ modifiers: ['ControlOrMeta'] })
    await row(page, 'Bruno').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Duplicate 2 blocks' }).click()
    await expect.poll(() => rows(page)).toEqual(['Meeting', 'Bruno', 'Plans', 'Bruno', 'Plans', 'see Meeting'])
  } finally {
    await ws.close()
  }
})

test('Select All takes the row\'s text first, then every row of the page, which then copy', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await text(page, 'Bruno').click()
    await clickMenu(app, 'Select All')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('Bruno')
    await clickMenu(app, 'Select All')
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(TOP.length)
    // A closed row's rows come with it.
    await page.keyboard.press('ControlOrMeta+c')
    await expect
      .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
      .toBe(`* Meeting\n** Agreed on budget\n* Bruno\n* Plans\n* see [[id:${MEETING}][Meeting]]\n`)
  } finally {
    await ws.close()
  }
})

test('Select All climbs from a nested row: itself, its parent, the parent\'s siblings, every row', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await row(page, 'Meeting').locator('.outline-item-bullet').first().click()
    await text(page, 'Agreed on budget').click()
    const selected = () =>
      page.locator('.outline-item-row.is-selected .block-editor-input').evaluateAll(els => els.map(el => (el.textContent ?? '').replace(/\u200b/g, '')))
    await clickMenu(app, 'Select All')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('Agreed on budget')
    // Its siblings: it has none, so the row alone.
    await clickMenu(app, 'Select All')
    await expect.poll(selected).toEqual(['Agreed on budget'])
    // Its parent, with its children.
    await clickMenu(app, 'Select All')
    await expect.poll(selected).toEqual(['Meeting', 'Agreed on budget'])
    // The parent's siblings: the page's rows, so every row.
    await clickMenu(app, 'Select All')
    await expect.poll(selected).toEqual(['Meeting', 'Agreed on budget', 'Bruno', 'Plans', 'see Meeting'])
    // A click-selected row paints with its children on the next press.
    await page.keyboard.press('Escape')
    await selectRow(page, 'Meeting')
    await expect.poll(selected).toEqual(['Meeting'])
    await clickMenu(app, 'Select All')
    await expect.poll(selected).toEqual(['Meeting', 'Agreed on budget', 'Bruno', 'Plans', 'see Meeting'])
  } finally {
    await ws.close()
  }
})

test('Paste as Clones places the copied row itself', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await selectRow(page, 'Bruno')
    await page.keyboard.press('ControlOrMeta+c')
    await page.keyboard.press('Escape')
    await row(page, 'Meeting').locator('.outline-item-bullet').first().click()
    await selectRow(page, 'Agreed on budget')
    await clickMenu(app, 'Paste as Clones')
    await expect.poll(() => org(ws.dir)).toContain(`**** Agreed on budget\n**** [[ref:${ANDRE}][Bruno]]\n`)
  } finally {
    await ws.close()
  }
})

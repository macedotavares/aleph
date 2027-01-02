// The dropdowns of View… and of a search's criteria open the shared picker
// (#2490): a search field where the list scrolls, none where it fits. In a
// row's floating panel, itself a popover, the picker leaves the panel open.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { formatPropertyName, present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'
import { choose, picker } from './dropdowns.js'
import { editorWithText } from './rows.js'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const { drawer } = madeAt('[2026-11-20 Fri 09:00]')
const id = (n: number) => `dd000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const LONG_NAME = 'where the recipe was first written down and by whom'
const NAMES = ['author', 'budget', 'city', 'due', 'editor', 'format', 'genre', 'height', 'journal', 'kitchen', 'language', LONG_NAME]
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Recipes
${drawer(id(1))}**** Soup  :dish:
${drawer(
  id(2),
  NAMES.map((_, i) => `:f${i}: x${i}\n`)
    .join('')
    .replace(/:f(\d+):/g, (_, i) => `:${present(NAMES[Number(i)]).replace(/ /g, '_')}:`),
)}*** Plain
${drawer(id(3))}**** Bread
${drawer(id(4))}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** dish
${drawer(id(5))}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}${NAMES.map((n, i) => `*** ${n}\n${drawer(id(20 + i), ':TYPE: free\n:MULTI: false\n')}`).join('')}`

const SHOTS = process.env['DROPDOWN_SHOTS']
async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return
  mkdirSync(SHOTS, { recursive: true })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

const panelOf = (page: Page) => page.locator('.view-panel')
const search = (page: Page) => picker(page).locator('.picker-search')
const items = (page: Page) => picker(page).locator('.picker-item')

async function openView(page: Page, name: string): Promise<void> {
  await editorWithText(page, name).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'View…' }).click()
  await expect(panelOf(page)).toBeVisible()
}

test('a long list of properties has a search field, and picking leaves the floating panel open', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openView(page, 'Recipes')
    const sort = panelOf(page).getByLabel('Sort by')
    await sort.click()
    await expect(search(page)).toBeFocused()
    await expect(items(page)).toHaveCount(4 + NAMES.length)
    await shot(page, 'sort-long')
    await page.keyboard.type('gen')
    await expect(items(page)).toHaveText(['genre'])
    await page.keyboard.press('Enter')
    await expect(picker(page)).toHaveCount(0)
    await expect(panelOf(page)).toBeVisible()
    await expect(sort).toHaveText('genre')
    await expect(sort).toBeFocused()
    await expect.poll(() => workspaceText(ws.dir)).toContain(':SORT: field genre')

    // Escape closes the picker, and the panel on the next press.
    await sort.click()
    await expect(search(page)).toBeFocused()
    await expect(picker(page).locator('.picker-item.is-active')).toHaveText('genre')
    await page.keyboard.press('Escape')
    await expect(picker(page)).toHaveCount(0)
    await expect(panelOf(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panelOf(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a list that fits has no search field, and takes the keys without the page hearing them', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openView(page, 'Plain')
    const sort = panelOf(page).getByLabel('Sort by')
    const rows = await page.locator('.outline-item-row[data-row-key]').count()
    await sort.focus()
    await page.keyboard.press('ArrowDown')
    await expect(items(page)).toHaveText(['Your order', 'Text', 'Date created', 'Date edited'])
    await expect(search(page)).toHaveCount(0)
    await expect(picker(page).locator('.picker-list')).toBeFocused()
    await shot(page, 'sort-short')
    await page.keyboard.press('d')
    await expect(picker(page).locator('.picker-item.is-active')).toHaveText('Date created')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(sort).toHaveText('Date edited')
    await expect(sort).toBeFocused()
    await expect(panelOf(page)).toBeVisible()
    await expect(page.locator('.outline-item-row[data-row-key]')).toHaveCount(rows)
  } finally {
    await ws.close()
  }
})

test("a filter's pickers leave the floating panel open, and a press on the page closes both", async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await openView(page, 'Recipes')
    const panel = panelOf(page)
    await panel.getByRole('button', { name: '+ Tag' }).click()
    await panel.locator('.search-clause-add-value').click()
    await items(page)
      .filter({ hasText: /^dish$/ })
      .click()
    await expect(panel.locator('.search-clause-chip')).toHaveText('dish')
    // A press in the panel closes the picker alone.
    await panel.locator('.view-panel-label', { hasText: 'Filter' }).click()
    await expect(picker(page)).toHaveCount(0)
    await expect(panel).toBeVisible()

    // The tag binds no property, so it goes before a property joins it.
    await panel.locator('.search-clause-row').hover()
    await panel.locator('.search-clause-row .remove-button').click()
    await panel.getByRole('button', { name: '+ Property' }).click()
    const clause = panel.locator('.search-clause-row').last()
    await clause.locator('.search-clause-property-select').click()
    await expect(search(page)).toBeFocused()
    await shot(page, 'clause-property')
    await page.keyboard.type('kit')
    await page.keyboard.press('Enter')
    await expect(clause.locator('.search-clause-property-select')).toHaveText('Kitchen')
    await choose(clause.locator('.search-clause-op-select'), 'is not')
    await expect(clause.locator('.search-clause-op-select')).toHaveText('is not')

    // Eighteen relations: a search field.
    await panel.getByRole('button', { name: '+ Node' }).click()
    await panel.locator('.search-clause-row').last().locator('.search-clause-op-select').click()
    await expect(search(page)).toBeFocused()

    // A date's calendar, which the panel closed with too.
    await page.keyboard.press('Escape')
    await panel.getByRole('button', { name: '+ Date' }).click()
    const date = panel.locator('.search-clause-row').last()
    await choose(date.locator('.search-clause-op-select').nth(1), 'after')
    await date.getByText('Pick a date').click()
    await expect(page.locator('.calendar-date-picker')).toBeVisible()
    await expect(panel).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.calendar-date-picker')).toHaveCount(0)
    await expect(panel).toBeVisible()

    await panel.getByLabel('Group by').click()
    await expect(picker(page)).toBeVisible()
    const box = present(await page.locator('.app-main').first().boundingBox())
    await page.mouse.click(box.x + box.width - 6, box.y + box.height - 6)
    await expect(picker(page)).toHaveCount(0)
    await expect(panel).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('ten choices show whole, and a long name is cut short inside a narrow panel', async () => {
  // Three built-in sorts, Your order and six properties make ten.
  const six = SOURCE.replace(/:(due|height|journal|kitchen|language|genre): x\d+\n/g, '')
  const ws = await launchWith(six)
  const { page } = ws
  try {
    await ws.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setContentSize(640, 820)
    })
    await gotoSection(page, 'Notebook')
    await openView(page, 'Recipes')
    const sort = panelOf(page).getByLabel('Sort by')
    await sort.click()
    await expect(items(page)).toHaveCount(10)
    await expect(search(page)).toHaveCount(0)
    const list = picker(page).locator('.picker-list')
    expect(await list.evaluate((l) => l.scrollHeight <= l.clientHeight)).toBe(true)
    await shot(page, 'sort-ten')
    await items(page).filter({ hasText: LONG_NAME }).click()
    await expect(sort).toHaveText(LONG_NAME)
    await shot(page, 'narrow-long-name')
    const fits = await panelOf(page).evaluate((panel) => {
      const right = panel.getBoundingClientRect().right
      return {
        scrolls: panel.scrollWidth > panel.clientWidth + 1,
        out: [...panel.querySelectorAll('.select-control')].filter((c) => c.getBoundingClientRect().right > right).length,
      }
    })
    expect(fits).toEqual({ scrolls: false, out: 0 })

    await panelOf(page).getByRole('button', { name: '+ Property' }).click()
    const clause = panelOf(page).locator('.search-clause-row').last()
    await choose(clause.locator('.search-clause-property-select'), formatPropertyName(LONG_NAME))
    await shot(page, 'narrow-clause')
    const clauseFits = await clause.evaluate((row) => row.scrollWidth <= row.clientWidth + 1)
    expect(clauseFits).toBe(true)
  } finally {
    await ws.close()
  }
})

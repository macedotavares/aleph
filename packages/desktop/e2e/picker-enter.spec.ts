// Enter pressed straight after typing takes the match for what was typed, in
// every kind of picker (backlog #2176). Each list first shows something else,
// then the name is typed and entered with no wait.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { rowWithText } from './rows.js'
import { propertyTexts } from '../test-support/org-text.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer, heading } = madeAt('[2026-09-25 Thu 09:00]')
const id = (n: number) => `f2176000-0000-4000-a000-${String(n).padStart(12, '0')}`

const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${heading(3, 'Apricot tart :archive:', id(1))}${heading(3, 'Flatbread', id(2))}${heading(3, 'Season', id(3))}${heading(3, 'Pantry :seasonal:', id(4))}`

interface Invoke {
  aleph: { invoke: (c: string, a: unknown) => Promise<unknown> }
}

const property = (page: Page, name: string) =>
  page.evaluate((n) => (window as Window & Invoke).aleph.invoke('create_property_definition', { name: n, propType: 'free', multi: false }), name)

const text = (page: Page, title: string) => rowWithText(page, title).locator('.block-editor-input').first()
const items = (page: Page) => page.locator('.picker-item')
const search = (page: Page) => page.locator('.picker-search')

/** How many headings are called `title`, tags aside: two is a duplicate made. */
const headings = (ws: Workspace, title: string) => (workspaceText(ws.dir).match(new RegExp(`^\\*+ ${title}(\\s+:\\S+:)?$`, 'gm')) ?? []).length

/** Types with no wait, and presses `key` at once. */
async function enter(page: Page, typed: string, key = 'Enter'): Promise<void> {
  await page.keyboard.type(typed)
  await page.keyboard.press(key)
}

async function run<T>(body: (ws: Workspace, page: Page) => Promise<T>): Promise<void> {
  const ws = await launchWith(TREE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await body(ws, ws.page)
  } finally {
    await ws.close()
  }
}

async function newRow(page: Page): Promise<void> {
  await page.locator('.outline-item-add-row').first().click()
  await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveCount(1)
}

/** Cmd+K over the Flatbread row, the entry typed and entered at once. */
async function palette(page: Page, name: string): Promise<void> {
  await text(page, 'Flatbread').click()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('dialog', { name: 'Actions' })).toBeVisible()
  await enter(page, name)
}

test('Set property takes the property typed, and its value', () =>
  run(async (ws, page) => {
    await property(page, 'Allergen')
    await property(page, 'Season')
    await property(page, 'Source')
    await text(page, 'Apricot tart').click()
    await text(page, 'Flatbread').click({ modifiers: ['Shift'] })
    await page.getByRole('toolbar', { name: 'Rows' }).locator('[data-action="selection.set-property"]').click()
    await expect(search(page)).toBeFocused()
    await expect(items(page).first()).toHaveText('Allergen')
    await enter(page, 'Season')
    await expect(search(page)).toHaveAttribute('placeholder', 'Set Season to…')
    await expect(search(page)).toBeFocused()
    await enter(page, 'Autumn')
    await expect.poll(() => propertyTexts(workspaceText(ws.dir), 'Season')).toEqual(['Autumn', 'Autumn'])
    expect(propertyTexts(workspaceText(ws.dir), 'Allergen')).toEqual([])
  }))

test('Move to… from Cmd+K, the entry and the node each entered at once', () =>
  run(async (ws, page) => {
    await palette(page, 'Move to')
    await expect(search(page)).toBeFocused()
    await expect(items(page).first()).toBeVisible()
    await enter(page, 'Season')
    await expect(search(page)).toHaveCount(0)
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/\*\*\* Season\n(?:(?!\*).*\n)*\*\*\*\* Flatbread/)
  }))

test('Add tag on a selection takes the tag typed, and makes no second one', () =>
  run(async (ws, page) => {
    await text(page, 'Flatbread').click()
    await text(page, 'Season').click({ modifiers: ['Shift'] })
    await page.getByRole('toolbar', { name: 'Rows' }).locator('[data-action="row.add-tag"]').click()
    await expect(search(page)).toBeFocused()
    await expect(items(page).first()).toHaveText('#archive')
    await enter(page, 'seasonal')
    await expect(search(page)).toHaveCount(0)
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/^\*\*\* Flatbread\s+:seasonal:$/m)
    expect(workspaceText(ws.dir)).toMatch(/^\*\*\* Season\s+:seasonal:$/m)
  }))

test('@ in a row links the node typed and makes no second one; typing on follows the link', () =>
  run(async (ws, page) => {
    await newRow(page)
    await enter(page, '@Season')
    await page.keyboard.type(' soon')
    const editor = page.locator('.outline-item-row .block-editor-input:focus')
    await expect(editor.locator('.inline-link')).toHaveAttribute('data-link-id', id(3))
    await expect(editor).toContainText('Season soon')
    await expect.poll(() => workspaceText(ws.dir)).toContain('[[id:' + id(3))
    expect(headings(ws, 'Season')).toBe(1)
  }))

test('# in a row, Enter and Escape typed in one go: the row has the tag', () =>
  run(async (ws, page) => {
    await text(page, 'Flatbread').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' #seasonal')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/^\*\*\* Flatbread\s+:seasonal:$/m)
  }))

test('# in a row takes the tag typed', () =>
  run(async (ws, page) => {
    await text(page, 'Flatbread').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' #')
    await expect(page.locator('.mention-autocomplete-item').first()).toBeVisible()
    await enter(page, 'seasonal')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/^\*\*\* Flatbread\s+:seasonal:$/m)
  }))

test('the row menu’s Add tag takes the tag typed', () =>
  run(async (ws, page) => {
    await rowWithText(page, 'Flatbread').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Add tag' }).click()
    await expect(page.locator('.block-tag-input')).toBeFocused()
    await enter(page, 'seasonal')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/^\*\*\* Flatbread\s+:seasonal:$/m)
  }))

test('@ on selected text links the node typed and makes no second one', () =>
  run(async (ws, page) => {
    await text(page, 'Flatbread').click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('@')
    const box = page.locator('.mention-autocomplete--with-search input')
    await expect(box).toBeFocused()
    await enter(page, 'Season')
    await expect(box).toHaveCount(0)
    await expect.poll(() => workspaceText(ws.dir)).toContain(`[[id:${id(3)}][Flatbread]]`)
    expect(headings(ws, 'Season')).toBe(1)
  }))

test('a formula’s @ takes the node typed', () =>
  run(async (ws, page) => {
    await newRow(page)
    await page.keyboard.type('=@')
    await expect(page.locator('[role="listbox"][aria-label="Formula suggestions"]')).toBeVisible()
    await enter(page, 'Season')
    await expect.poll(() => workspaceText(ws.dir)).toContain('[[id:' + id(3))
    expect(headings(ws, 'Season')).toBe(1)
  }))

test('Cmd+F opens the result of what was typed', () =>
  run(async (_ws, page) => {
    await page.keyboard.press('ControlOrMeta+f')
    await enter(page, 'Apri')
    await expect(page.locator('.global-search-modal')).toHaveCount(0)
    await expect(page.locator('.hoist-title')).toContainText('Apricot tart')
  }))

test('Cmd+K runs the action typed', () =>
  run(async (_ws, page) => {
    await palette(page, 'Move to')
    await expect(search(page)).toBeFocused()
    await expect(search(page)).toHaveAttribute('placeholder', 'Move to…')
  }))

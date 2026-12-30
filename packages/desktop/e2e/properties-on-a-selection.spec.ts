// Set property on a selection (docs/plans/properties-on-a-selection.md, backlog
// #2143): the list holds every property and makes a new one, one value goes to
// every highlighted row that can take it, rows that never had it among them,
// and one Cmd+Z takes it all back.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { rowWithText } from './rows.js'
import { propertyTexts } from '../test-support/org-text.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer, heading } = madeAt('[2026-09-25 Thu 09:00]')

const RECIPES = ['Lentil soup', 'Flatbread', 'Plum tart', 'Miso broth', 'Oat crumble']
const id = (n: number) => `f2143000-0000-4000-a000-${String(n).padStart(12, '0')}`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

const TREE = HEAD + RECIPES.map((r, i) => heading(3, r, id(i + 1))).join('')

/** The first recipe open over two steps. */
const STEPS = `${HEAD}${heading(3, 'Lentil soup', id(1))}${heading(4, 'Rinse the lentils', id(11))}${heading(4, 'Simmer', id(12))}${heading(3, 'Flatbread', id(2))}`

interface Invoke {
  aleph: { invoke: (c: string, a: unknown) => Promise<unknown> }
}

const invoke = (page: Page, channel: string, args: Record<string, unknown>): Promise<unknown> =>
  page.evaluate(([c, a]) => (window as Window & Invoke).aleph.invoke(c, a), [channel, args] as const)

const text = (page: Page, title: string) => rowWithText(page, title).locator('.block-editor-input').first()
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Rows' })
const items = (page: Page) => page.locator('.picker-item')
const search = (page: Page) => page.locator('.picker-search')
const toast = (page: Page) => page.locator('.toast').first()
const selected = (page: Page) => page.locator('.app-main .outline-item-row.is-selected')

const values = (ws: Workspace, property: string) => () => propertyTexts(workspaceText(ws.dir), property).sort()

const definitions = async (page: Page): Promise<Array<{ id: string; name: string }>> =>
  (await invoke(page, 'get_property_definitions', {})) as Array<{ id: string; name: string }>

const names = async (page: Page) => (await definitions(page)).map((d) => d.name)

/** A property made by the app's own call, and `held` of it given to the rows by number. */
async function property(page: Page, name: string, held: Array<[number, string]> = []): Promise<void> {
  const made = (await invoke(page, 'create_property_definition', { name, propType: 'free', multi: false })) as { id: string }
  for (const [n, value] of held) await invoke(page, 'set_field_on_blocks', { request: { propertyId: made.id, blockIds: [id(n)], value, refBlockId: null } })
}

async function select(page: Page, from: string, to: string): Promise<void> {
  await text(page, from).click()
  await text(page, to).click({ modifiers: ['Shift'] })
  await expect(toolbar(page)).toBeVisible()
}

async function openSetProperty(page: Page): Promise<void> {
  await toolbar(page).locator('[data-action="selection.set-property"]').click()
  await expect(search(page)).toBeFocused()
}

/** Types a name and picks it once the list has narrowed to it. */
async function choose(page: Page, typed: string, entry = typed): Promise<void> {
  await page.keyboard.type(typed)
  await expect(items(page).first()).toHaveText(entry)
  await page.keyboard.press('Enter')
}

/** Types a value at the value step and picks the first entry. */
async function give(page: Page, property: string, value: string): Promise<void> {
  await expect(search(page)).toHaveAttribute('placeholder', `Set ${property} to…`)
  await expect(search(page)).toBeFocused()
  await page.keyboard.type(value)
  await expect(items(page).first()).toHaveText(`“${value}”`)
  await page.keyboard.press('Enter')
}

test('Set property lists every property, what the rows hold first, and gives the one picked to all five', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await property(page, 'Cooking time', [
      [1, '20 min'],
      [2, '45 min'],
    ])
    await property(page, 'Season')
    await property(page, 'Allergen')
    await select(page, 'Lentil soup', 'Oat crumble')
    await openSetProperty(page)
    await expect(search(page)).toHaveAttribute('placeholder', 'Set a property on 5 nodes…')
    await expect(items(page)).toHaveText(['Cooking TimeMixed · 2 of 5', 'Allergen', 'Season'])
    await page.keyboard.type('Season')
    await expect(items(page)).toHaveText(['Season'])
    await page.keyboard.press('Enter')
    await give(page, 'Season', 'Autumn')

    await expect(toast(page)).toContainText('Set Season on 5 nodes')
    await expect.poll(values(ws, 'Season')).toEqual(Array(5).fill('Autumn'))
    await expect(selected(page)).toHaveCount(5)
    await expect(toolbar(page)).toBeVisible()
    // No click first: the keys are the app's again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(values(ws, 'Season')).toEqual([])
    await expect.poll(values(ws, 'Cooking time')).toEqual(['20 min', '45 min'])
  } finally {
    await ws.close()
  }
})

test('a new name makes a property with its value on every row; one Cmd+Z takes both; a redo brings both back', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await select(page, 'Lentil soup', 'Oat crumble')
    await openSetProperty(page)
    await page.keyboard.type('Difficulty')
    await expect(items(page).first()).toHaveText('+ Create property “Difficulty”')
    await page.keyboard.press('Enter')
    await give(page, 'Difficulty', 'easy')
    await expect(toast(page)).toContainText('Set Difficulty on 5 nodes')
    await expect.poll(values(ws, 'Difficulty')).toEqual(Array(5).fill('easy'))
    const made = (await definitions(page)).find((d) => d.name === 'Difficulty')?.id
    expect(made).toBeDefined()

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(values(ws, 'Difficulty')).toEqual([])
    await expect.poll(() => names(page)).not.toContain('Difficulty')

    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(values(ws, 'Difficulty')).toEqual(Array(5).fill('easy'))
    await expect.poll(async () => (await definitions(page)).find((d) => d.name === 'Difficulty')?.id).toBe(made)
  } finally {
    await ws.close()
  }
})

test('Escape at the value leaves the files as they were', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await select(page, 'Lentil soup', 'Oat crumble')
    const before = workspaceText(ws.dir)
    await openSetProperty(page)
    await page.keyboard.type('Difficulty')
    await expect(items(page).first()).toHaveText('+ Create property “Difficulty”')
    await page.keyboard.press('Enter')
    await expect(search(page)).toHaveAttribute('placeholder', 'Set Difficulty to…')
    await expect(search(page)).toBeFocused()
    await page.keyboard.type('easy')
    await page.keyboard.press('Escape')
    await expect(search(page)).toHaveCount(0)
    expect(await names(page)).not.toContain('Difficulty')
    // Longer than a save takes to leave.
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir)).toBe(before)
  } finally {
    await ws.close()
  }
})

test('a value replaces the ones two rows held, and Cmd+Z brings each back', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await property(page, 'Cooking time', [
      [1, '20 min'],
      [2, '45 min'],
    ])
    await select(page, 'Lentil soup', 'Oat crumble')
    await openSetProperty(page)
    await expect(items(page).first()).toHaveText('Cooking TimeMixed · 2 of 5')
    await page.keyboard.press('Enter')
    await give(page, 'Cooking Time', '30 min')
    await expect.poll(values(ws, 'Cooking time')).toEqual(Array(5).fill('30 min'))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(values(ws, 'Cooking time')).toEqual(['20 min', '45 min'])
  } finally {
    await ws.close()
  }
})

test('an open recipe’s selected steps get it too, and its open Properties’ values don’t', async () => {
  const ws = await launchWith(STEPS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await property(page, 'Source', [[1, 'Grandmother']])
    await property(page, 'Season')
    // The recipe opens over its Properties and its steps.
    await text(page, 'Lentil soup').click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(text(page, 'Simmer')).toBeVisible()
    await expect(page.locator('.app-main .block-editor-input', { hasText: 'Grandmother' })).toBeVisible()
    await page.keyboard.press('Escape')
    await select(page, 'Lentil soup', 'Flatbread')
    await openSetProperty(page)
    await expect(search(page)).toHaveAttribute('placeholder', 'Set a property on 4 nodes…')
    await choose(page, 'Season')
    await give(page, 'Season', 'Winter')
    await expect(toast(page)).toContainText('Set Season on 4 nodes')
    await expect.poll(values(ws, 'Season')).toEqual(Array(4).fill('Winter'))
  } finally {
    await ws.close()
  }
})

test('the property is still there after a relaunch', async () => {
  const ws = await launchWith(TREE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await select(ws.page, 'Lentil soup', 'Oat crumble')
    await openSetProperty(ws.page)
    await choose(ws.page, 'Difficulty', '+ Create property “Difficulty”')
    await give(ws.page, 'Difficulty', 'easy')
    await expect.poll(values(ws, 'Difficulty')).toEqual(Array(5).fill('easy'))
    const page = await ws.relaunch()
    const held = async () => {
      const fields = (await invoke(page, 'get_block_properties', { blockId: id(5) })) as Array<{ key: string; values: unknown[] }>
      return fields.map((f) => [f.key, f.values.length])
    }
    await expect.poll(held).toEqual([['Difficulty', 1]])
    expect(values(ws, 'Difficulty')()).toEqual(Array(5).fill('easy'))
  } finally {
    await ws.close()
  }
})

test('Repeat gives the property to a row that never had it', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await property(page, 'Season')
    await select(page, 'Lentil soup', 'Flatbread')
    await openSetProperty(page)
    await choose(page, 'Season')
    await give(page, 'Season', 'Autumn')
    await expect.poll(values(ws, 'Season')).toEqual(['Autumn', 'Autumn'])
    await page.keyboard.press('Escape')
    await select(page, 'Plum tart', 'Miso broth')
    await page.keyboard.press('ControlOrMeta+Shift+y')
    await expect.poll(values(ws, 'Season')).toEqual(Array(4).fill('Autumn'))
  } finally {
    await ws.close()
  }
})

const menuItem = (page: Page, label: string) => page.locator('.block-context-menu-item', { hasText: label })

test('the menu on a selected row sets the property on every selected row', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await property(page, 'Season')
    await select(page, 'Lentil soup', 'Oat crumble')
    await rowWithText(page, 'Plum tart').click({ button: 'right' })
    await menuItem(page, 'Set property on 5 nodes…').click()
    await expect(search(page)).toBeFocused()
    await choose(page, 'Season')
    await give(page, 'Season', 'Autumn')
    await expect(toast(page)).toContainText('Set Season on 5 nodes')
    await expect.poll(values(ws, 'Season')).toEqual(Array(5).fill('Autumn'))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(values(ws, 'Season')).toEqual([])
  } finally {
    await ws.close()
  }
})

test('the menu on a row outside the selection says Add property…', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await select(page, 'Lentil soup', 'Flatbread')
    await rowWithText(page, 'Miso broth').click({ button: 'right' })
    await expect(menuItem(page, 'Add property…')).toBeVisible()
    await expect(menuItem(page, 'Set property')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('the menu’s Set property works on a parent selected with its child', async () => {
  const ws = await launchWith(STEPS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await property(page, 'Season')
    await text(page, 'Lentil soup').click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(text(page, 'Simmer')).toBeVisible()
    await page.keyboard.press('Escape')
    await select(page, 'Lentil soup', 'Rinse the lentils')
    await rowWithText(page, 'Rinse the lentils').click({ button: 'right' })
    await menuItem(page, 'Set property on 2 nodes…').click()
    await choose(page, 'Season')
    await give(page, 'Season', 'Winter')
    await expect.poll(values(ws, 'Season')).toEqual(['Winter', 'Winter'])
  } finally {
    await ws.close()
  }
})

// Backlog #2177: the menu treats a selection as the toolbar does.
test('the menu’s Add tag on a selection leaves a value row out', async () => {
  const ws = await launchWith(STEPS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await property(page, 'Source', [[1, 'Grandmother']])
    await text(page, 'Lentil soup').click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(page.locator('.app-main .block-editor-input', { hasText: 'Grandmother' })).toBeVisible()
    await page.keyboard.press('Escape')
    await select(page, 'Lentil soup', 'Rinse the lentils')
    await rowWithText(page, 'Rinse the lentils').click({ button: 'right' })
    await menuItem(page, 'Add tag to 2 nodes…').click()
    await expect(page.locator('.block-tag-input')).toHaveAttribute('placeholder', 'Tag 2 nodes…')
    await page.keyboard.type('winter')
    await page.keyboard.press('Enter')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/^\*\*\* Lentil soup\s+:winter:$/m)
    expect(workspaceText(ws.dir)).toMatch(/Rinse the lentils\s+:winter:$/m)
    // Longer than a save takes to leave.
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir).match(/:winter:/g)).toHaveLength(2)
  } finally {
    await ws.close()
  }
})

test('with no properties, Set property says to type a name', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await select(page, 'Lentil soup', 'Flatbread')
    await openSetProperty(page)
    await expect(page.locator('.picker-empty')).toHaveText('No properties to set yet. Type a name to create one.')
  } finally {
    await ws.close()
  }
})

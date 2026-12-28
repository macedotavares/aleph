// The rows' toolbar (backlog #112, docs/plans/rows-toolbar.md): over two or
// more selected rows, buttons for what the selection's keys and menu do:
// Move to…, Duplicate, Indent, Outdent, Tick done while a selected row is an
// open task, and Delete, each one Cmd+Z. One selected row shows none. Parts 2
// and 3: Add tag, Remove tag and Set property, each one Cmd+Z, and Repeat
// (Cmd+Shift+Y, #144) sets the property again.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { propertyTexts, withoutPropertyDrawers } from '../test-support/org-text.js'
import { madeAt } from '../test-support/org-headings.js'
import { rowWithText } from './rows.js'

const { drawer } = madeAt('[2026-09-25 Thu 09:00]')

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}`

const TREE = `${HEAD}*** Anchor
*** Ballast
*** Capstan
*** Davit
*** Eyebolt
`

const TASKS = `${HEAD}*** TODO Caulk the seams
*** TODO Coil the lines
*** DONE Sand the mast
*** Spare oars
`

const TAGGED = `${HEAD}*** Anchor
*** Ballast :cargo:
*** Capstan :cargo:deck:
*** Davit
`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))

const text = (page: Page, title: string) => rowWithText(page, title).locator('.block-editor-input').first()
const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Rows' })
const button = (page: Page, action: string) => toolbar(page).locator(`[data-action="${action}"]`)

test('two selected rows show the toolbar; Indent, Outdent and Duplicate act on both, each one Cmd+Z', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Ballast').click({ modifiers: ['ControlOrMeta'] })
    await expect(toolbar(page)).toHaveCount(0)
    await text(page, 'Capstan').click({ modifiers: ['ControlOrMeta'] })
    await expect(toolbar(page)).toBeVisible()
    await expect(toolbar(page).getByRole('button')).toHaveCount(8)
    await expect(button(page, 'selection.tick-done')).toHaveCount(0)

    await button(page, 'row.indent').click()
    await expect.poll(() => org(ws.dir)).toContain('*** Anchor\n**** Ballast\n**** Capstan\n*** Davit')
    // The selection holds through a press.
    await expect(toolbar(page)).toBeVisible()
    await button(page, 'row.outdent').click()
    await expect.poll(() => org(ws.dir)).toContain('*** Anchor\n*** Ballast\n*** Capstan\n*** Davit')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Anchor\n**** Ballast\n**** Capstan\n*** Davit')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Anchor\n*** Ballast\n*** Capstan\n*** Davit')

    await button(page, 'row.duplicate').click()
    await expect.poll(() => org(ws.dir)).toContain('*** Ballast\n*** Capstan\n*** Ballast\n*** Capstan\n*** Davit')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Ballast\n*** Capstan\n*** Davit')

    // The selection dropped: the toolbar goes.
    await page.keyboard.press('Escape')
    await expect(toolbar(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('Move to… opens the picker in the toolbar’s place; Delete takes both rows', async () => {
  const ws = await launchWith(TREE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Ballast').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Eyebolt').click({ modifiers: ['ControlOrMeta'] })
    await button(page, 'row.move-to').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await expect(toolbar(page)).toHaveCount(0)
    await page.keyboard.type('Davit')
    await expect(page.locator('.picker-item .suggestion-row-title')).toHaveText(['Davit'])
    await page.keyboard.press('Enter')
    await expect.poll(() => org(ws.dir)).toContain('*** Davit\n**** Ballast\n**** Eyebolt\n')

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Anchor\n*** Ballast\n*** Capstan')

    await text(page, 'Capstan').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Davit').click({ modifiers: ['ControlOrMeta'] })
    await button(page, 'row.delete').click()
    await expect.poll(() => org(ws.dir)).not.toContain('*** Capstan')
    expect(org(ws.dir)).not.toContain('*** Davit')
    await expect(toolbar(page)).toHaveCount(0)

    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** Capstan\n*** Davit')
  } finally {
    await ws.close()
  }
})

test('Tick done ticks every selected open task, leaves the rest, and goes; one Cmd+Z', async () => {
  const ws = await launchWith(TASKS)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Caulk the seams').click()
    await text(page, 'Spare oars').click({ modifiers: ['Shift'] })
    await expect(button(page, 'selection.tick-done')).toBeVisible()
    await button(page, 'selection.tick-done').click()
    // A ticked task gains its CLOSED line; the one done already and the plain row stay as they were.
    await expect.poll(() => org(ws.dir)).toMatch(/\*\*\* DONE Caulk the seams\nCLOSED: \[[^\]]+\]\n\*\*\* DONE Coil the lines\nCLOSED: /)
    expect(org(ws.dir)).toContain('*** DONE Sand the mast\n*** Spare oars')
    await expect(button(page, 'selection.tick-done')).toHaveCount(0)
    await expect(toolbar(page)).toBeVisible()

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws.dir)).toContain('*** TODO Caulk the seams\n*** TODO Coil the lines\n*** DONE Sand the mast\n*** Spare oars')
  } finally {
    await ws.close()
  }
})

/** An IPC call from the window, as the app's own code makes it. */
const invoke = (page: Page, channel: string, args: Record<string, unknown>): Promise<unknown> =>
  page.evaluate(([c, a]) => (window as Window & { aleph: { invoke: (c: string, a: unknown) => Promise<unknown> } }).aleph.invoke(c, a), [
    channel,
    args,
  ] as const)

/** The tags a row's heading carries in the file, wherever it is written: a tagged row is filed in the Library. */
const tagsOf = (dir: string, title: string): string => new RegExp(`^\\*+ ${title}\\s+:(\\S*):$`, 'mu').exec(org(dir))?.[1] ?? ''

test('Add tag puts a new tag on every selected row; Remove tag lists each tag with its count and takes the one picked off; each one Cmd+Z', async () => {
  const ws = await launchWith(TAGGED)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Anchor').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Davit').click({ modifiers: ['ControlOrMeta'] })
    await button(page, 'row.add-tag').click()
    await expect(toolbar(page)).toHaveCount(0)
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('mooring')
    await expect(page.locator('.picker-item').first()).toHaveText('Create #mooring')
    await page.keyboard.press('Enter')
    await expect.poll(() => tagsOf(ws.dir, 'Anchor')).toBe('mooring')
    expect(tagsOf(ws.dir, 'Davit')).toBe('mooring')
    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => tagsOf(ws.dir, 'Anchor')).toBe('')
    expect(tagsOf(ws.dir, 'Davit')).toBe('')

    await page.keyboard.press('Escape')
    await text(page, 'Ballast').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Capstan').click({ modifiers: ['ControlOrMeta'] })
    await text(page, 'Davit').click({ modifiers: ['ControlOrMeta'] })
    await button(page, 'selection.remove-tag').click()
    const items = page.locator('.picker-item')
    await expect(items).toHaveCount(2)
    await expect(items.nth(0)).toContainText('#cargo')
    await expect(items.nth(0)).toContainText('2 of 3')
    await expect(items.nth(1)).toContainText('#deck')
    await expect(items.nth(1)).toContainText('1 of 3')
    await items.nth(0).click()
    await expect.poll(() => tagsOf(ws.dir, 'Capstan')).toBe('deck')
    expect(tagsOf(ws.dir, 'Ballast')).toBe('')
    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => tagsOf(ws.dir, 'Capstan')).toBe('cargo:deck')
    expect(tagsOf(ws.dir, 'Ballast')).toBe('cargo')
  } finally {
    await ws.close()
  }
})

const NESTED = `${HEAD}*** Anchor
**** Ballast
*** Capstan
`

test('Add tag reaches a selected row under a selected row', async () => {
  const ws = await launchWith(NESTED)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await text(page, 'Anchor').click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(text(page, 'Ballast')).toBeVisible()
    await page.keyboard.press('Escape')
    await text(page, 'Anchor').click()
    await text(page, 'Capstan').click({ modifiers: ['Shift'] })
    await button(page, 'row.add-tag').click()
    await expect(page.locator('.picker-search')).toBeFocused()
    await page.keyboard.type('mooring')
    await expect(page.locator('.picker-item').first()).toHaveText('Create #mooring')
    await page.keyboard.press('Enter')
    await expect.poll(() => tagsOf(ws.dir, 'Ballast')).toBe('mooring')
    expect(tagsOf(ws.dir, 'Anchor')).toBe('mooring')
    expect(tagsOf(ws.dir, 'Capstan')).toBe('mooring')
  } finally {
    await ws.close()
  }
})

test('Set property gives the property to every selected row and says so; one Cmd+Z; Cmd+Shift+Y sets it again', async () => {
  const ws = await launchWith(TAGGED)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const def = (await invoke(page, 'create_property_definition', { name: 'Hold', propType: 'free', multi: false })) as { id: string }
    await invoke(page, 'add_tag_property', { tag: 'cargo', propertyId: def.id })
    await text(page, 'Ballast').click()
    await text(page, 'Davit').click({ modifiers: ['Shift'] })
    await button(page, 'selection.set-property').click()
    const items = page.locator('.picker-item')
    await expect(items).toHaveCount(1)
    await expect(items.first()).toContainText('Hold')
    await expect(items.first()).toContainText('Empty · 2 of 3')
    await items.first().click()
    await expect(page.locator('.picker-search')).toHaveAttribute('placeholder', 'Set Hold to…')
    await page.keyboard.type('grain')
    await expect(items.first()).toHaveText('“grain”')
    await page.keyboard.press('Enter')
    await expect.poll(() => propertyTexts(workspaceText(ws.dir), 'Hold')).toEqual(['grain', 'grain', 'grain'])
    await expect(page.locator('.toast').first()).toContainText('Set Hold on 3 nodes')

    // Mixed once the rows differ: one Cmd+Z takes both values.
    await page.mouse.click(1200, 900)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => propertyTexts(workspaceText(ws.dir), 'Hold')).toEqual([])

    // Repeat sets it again on a new selection.
    await text(page, 'Ballast').click()
    await text(page, 'Capstan').click({ modifiers: ['Shift'] })
    await expect(toolbar(page)).toBeVisible()
    await page.keyboard.press('ControlOrMeta+Shift+y')
    await expect.poll(() => propertyTexts(workspaceText(ws.dir), 'Hold')).toEqual(['grain', 'grain'])
  } finally {
    await ws.close()
  }
})

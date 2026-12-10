// The rows' toolbar (backlog #112, docs/plans/rows-toolbar.md): over two or
// more selected rows, buttons for what the selection's keys and menu do:
// Move to…, Duplicate, Indent, Outdent, Tick done while a selected row is an
// open task, and Delete, each one Cmd+Z. One selected row shows none.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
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
    await expect(toolbar(page).getByRole('button')).toHaveCount(5)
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

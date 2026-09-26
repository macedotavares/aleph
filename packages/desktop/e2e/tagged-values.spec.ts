// A property whose values are nodes with a tag (Part 1, Stage 4,
// docs/plans/tagged-reference-values.md): Values · Nodes tagged #project
// lists the #project nodes, a pick references one, and a new name becomes
// a #project node.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-09-26 Sat 09:00]'
const d = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PROJECT = 'tv000000-0000-4000-a000-000000000001'
const TAGGED_SEARCH = ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["project"]}]}}\n'

/** `project` on `#task`, freeform, or already declared Nodes tagged #project. */
const workspace = (tagged: boolean) => `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Launch  :task:
${d('tv000000-0000-4000-a000-000000000010')}** Library
${d('00000000-0000-0000-0000-000000000002')}*** Apollo  :project:
${d('tv000000-0000-4000-a000-000000000020')}*** Gemini  :project:
${d('tv000000-0000-4000-a000-000000000021')}*** Rex  :client:
${d('tv000000-0000-4000-a000-000000000022')}** Tags
${d('00000000-0000-0000-0000-000000000004')}*** task
**** Fields
${d('tv000000-0000-4000-a000-000000000030', ':KIND: fields\n')}***** [[ref:${PROJECT}][project]]
*** project
*** client
** Properties
${d('00000000-0000-0000-0000-000000000005')}*** project
${d(PROJECT, `:TYPE: text\n:MULTI: false\n${tagged ? ':VALUES: tagged\n' : ''}`)}${tagged ? `**** Options
${d('tv000000-0000-4000-a000-000000000040', ':KIND: options\n')}***** Nodes tagged project
${d('tv000000-0000-4000-a000-000000000041', TAGGED_SEARCH)}` : ''}`

const org = (ws: Workspace) => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
const launchDrawer = (ws: Workspace) => org(ws).split('*** Launch')[1]?.split(':END:')[0] ?? ''
/** The Library's rows, as headings. */
const libraryOf = (ws: Workspace) => (org(ws).split('** Library')[1] ?? '').split(/^\*\* /m)[0] ?? ''

function row(page: Page, text: string) {
  return page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input, .clone-pill', { hasText: new RegExp(`^${text}$`) }) })
    .first()
}

const valuesRow = (page: Page) =>
  page.locator('.settings-row').filter({ has: page.locator('.settings-row-label', { hasText: /^Values$/ }) }).first()

const projectCell = (page: Page) =>
  page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^project$/ }) })
    .first()

async function startProjectValue(page: Page) {
  await gotoSection(page, 'Home')
  await row(page, 'Launch').locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(600)
  await projectCell(page).locator('.outline-item-add-row').first().click()
  await page.waitForTimeout(500)
}

const popup = (page: Page) => page.locator('.mention-autocomplete').first()

test('Values · Nodes tagged asks for the tag, lists its nodes, and survives a restart', async () => {
  const ws = await launchWith(workspace(false))
  let page = ws.page
  try {
    await gotoSection(page, 'Properties')
    await row(page, 'project').locator('.outline-item-bullet').first().click()
    await page.waitForTimeout(500)
    await valuesRow(page).locator('.settings-row-value').first().click()
    await page.locator('.settings-popover').getByText('Nodes tagged', { exact: true }).click()
    // The tag is asked for at once.
    await page.locator('.settings-popover').getByText('#project', { exact: true }).click()
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Nodes tagged', '#project'])
    await expect.poll(() => org(ws)).toMatch(/:VALUES: tagged\n/)
    await expect.poll(() => org(ws)).toMatch(/\* Nodes tagged project\n/)

    // The cell lists the #project nodes only.
    await startProjectValue(page)
    await expect(popup(page).locator('.mention-autocomplete-item')).toHaveText(['Gemini', 'Apollo'])
    await page.keyboard.type('gem')
    await expect(popup(page).locator('.mention-autocomplete-item')).toHaveText(['Gemini'])
    await page.keyboard.press('Enter')
    await expect(projectCell(page).locator('.property-field-values .clone-pill')).toHaveText('Gemini')
    await expect.poll(() => launchDrawer(ws)).toMatch(/:project: \[\[id:tv000000-0000-4000-a000-000000000021\]\[Gemini\]\]/)
    // The value leads to its node: a double-click on its bullet hoists it.
    await projectCell(page).locator('.property-field-values .outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Gemini')

    page = await ws.reopen()
    await gotoSection(page, 'Properties')
    await row(page, 'project').locator('.outline-item-bullet').first().click()
    await page.waitForTimeout(500)
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Nodes tagged', '#project'])
  } finally {
    await ws.close()
  }
})

test('a new name becomes a node with the tag, filed in the Library, and undo takes it back', async () => {
  const ws = await launchWith(workspace(true))
  const { page } = ws
  try {
    await startProjectValue(page)
    await page.keyboard.type('Mercury')
    await expect(popup(page).locator('.mention-autocomplete-create')).toHaveText('+ New #project "Mercury"')
    await page.keyboard.press('Enter')
    await expect(projectCell(page).locator('.property-field-values .clone-pill')).toHaveText('Mercury')
    await expect.poll(() => libraryOf(ws)).toMatch(/^\*\*\* Mercury\s+:project:$/m)
    await expect.poll(() => launchDrawer(ws)).toMatch(/:project: \[\[id:[^\]]+\]\[Mercury\]\]/)
    // Nothing was added to Options: the node is an option by its tag.
    expect(org(ws)).not.toMatch(/^\*+ Mercury$/m)

    await page.keyboard.press('Meta+z')
    await expect.poll(() => org(ws)).not.toContain('Mercury')
  } finally {
    await ws.close()
  }
})

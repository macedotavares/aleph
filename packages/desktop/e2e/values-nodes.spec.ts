// A field whose values are the nodes a search finds
// (docs/plans/one-field-type-for-writing.md): Values · Nodes on a Free field
// writes an empty search under the definition with its panel open, where any
// search is built; the cell lists what it finds; a new name becomes a node with the
// search's tag, a node that lives in its field when there is no search, and
// nothing for a search that asks for no tag.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { settingsRowLabels } from './field-settings.js'
import { gotoSection, launchWith, openFieldFromTray, type Workspace, workspaceText } from './workspace.js'
import { valueLinks } from '../test-support/org-text.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-09-26 Sat 09:00]'
const d = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PROJECT = 'tv000000-0000-4000-a000-000000000001'
const query = (clause: string) => `:KIND: search\n:QUERY: {"filter":{"kind":"all","children":[${clause}]}}\n`
const TAG_PROJECT = '{"kind":"tag","op":"has-any","tags":["project"]}'
const OPEN_TASKS = '{"kind":"task","state":"todo"}'

/**
 * `project` on `#task`, declared four ways: plain text; Values · Nodes with
 * no search; with a search that asks for no tag; with a search that asks
 * for #project.
 */
type Declared = 'text' | 'any-node' | 'untagged-search' | 'tagged-search'
const declaration: Record<Declared, string> = {
  text: d(PROJECT, ':TYPE: free\n:MULTI: false\n'),
  'any-node': d(PROJECT, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n'),
  'untagged-search': d(PROJECT, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n') +
    `**** Open tasks\n${d('tv000000-0000-4000-a000-000000000042', query(OPEN_TASKS))}`,
  'tagged-search': d(PROJECT, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n') +
    `**** Nodes tagged project\n${d('tv000000-0000-4000-a000-000000000043', query(TAG_PROJECT))}`,
}
const workspace = (declared: Declared) => `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Launch  :task:
${d('tv000000-0000-4000-a000-000000000010')}*** Liftoff  :task:
${d('tv000000-0000-4000-a000-000000000011')}** Library
${d('00000000-0000-0000-0000-000000000002')}*** Apollo  :project:
${d('tv000000-0000-4000-a000-000000000020')}*** Gemini  :project:
${d('tv000000-0000-4000-a000-000000000021')}*** Rex  :client:
${d('tv000000-0000-4000-a000-000000000022')}*** Car Rental  :client:
${d('tv000000-0000-4000-a000-000000000023')}** Tags
${d('00000000-0000-0000-0000-000000000004')}*** task
**** Fields
${d('tv000000-0000-4000-a000-000000000030', ':KIND: fields\n')}***** [[ref:${PROJECT}][project]]
*** project
*** client
** Properties
${d('00000000-0000-0000-0000-000000000005')}*** project
${declaration[declared]}`

const org = (ws: Workspace) => workspaceText(ws.dir)
// Each row's values as the links they name, from its Properties outline (docs/plans/fields-as-rows.md).
const launchDrawer = (ws: Workspace) => valueLinks(org(ws), 'tv000000-0000-4000-a000-000000000010')
const liftoffDrawer = (ws: Workspace) => valueLinks(org(ws), 'tv000000-0000-4000-a000-000000000011')
const trashText = (ws: Workspace) => {
  try {
    return readFileSync(join(ws.dir, '.aleph', 'trash.org'), 'utf8')
  } catch {
    return ''
  }
}
/** The Library's rows, as headings. */
const libraryOf = (ws: Workspace) => (org(ws).split('** Library')[1] ?? '').split(/^\*\* /m)[0] ?? ''
/** A search one level under the definition, asking for #project. */
const TAGGED_UNDER_DEF = /^(\*+) project\n[\s\S]*?^\1\* *\n:PROPERTIES:\n(?:.*\n)*?:KIND: search\n:QUERY: .*"tags":\["project"\]/m
/** The `project` definition and what is under it, in the file. */
// The anchor's heading as a whole line: a node's own Properties outline (`**** Properties`) holds the words too.
const projectDef = (ws: Workspace) => (org(ws).split(/^\*\* Properties$/m)[1] ?? '').split(/^\*\*\* (?!project)/m)[0] ?? ''

function row(page: Page, text: string) {
  return page
    .locator('.outline-item-row')
    .filter({ has: page.locator('.block-editor-input, .clone-pill', { hasText: new RegExp(`^${text}$`) }) })
    .first()
}

const typeRow = (page: Page) =>
  page.locator('.settings-row').filter({ has: page.locator('.settings-row-label', { hasText: /^Type$/ }) }).first()

const valuesRow = (page: Page) =>
  page.locator('.settings-row').filter({ has: page.locator('.settings-row-label', { hasText: /^Values$/ }) }).first()

/** The project field of the `n`th row open, in the page's order. */
const projectCell = (page: Page, n = 0) =>
  page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^project$/ }) })
    .nth(n)

async function openDefinition(page: Page) {
  await gotoSection(page, 'Properties')
  await row(page, 'project').locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(500)
}

async function startProjectValue(page: Page, rowName = 'Launch', n = 0) {
  if (n === 0) await gotoSection(page, 'Notebook')
  await row(page, rowName).locator('.outline-item-bullet').first().click()
  await page.waitForTimeout(600)
  await openFieldFromTray(page, 'Project')
  await projectCell(page, n).locator('.outline-item-add-row').first().click()
  await page.waitForTimeout(500)
}

const popup = (page: Page) => page.locator('.mention-autocomplete').first()

/**
 * The project value's text. A node only this field holds is the node itself
 * in it, its own text, where one held elsewhere too is a pill
 * (docs/plans/exact-clones.md, the answer of 2026-11-19).
 */
const valueText = (page: Page, n = 0) =>
  projectCell(page, n).locator('.property-field-values .outline-item-row[data-property-value-id] :is(.block-editor-input, .clone-pill)')
const valueRow = (page: Page, n = 0) => projectCell(page, n).locator('.property-field-values .outline-item-row[data-property-value-id]').first()
/** The id the drawer's project value names, with its label. */
const named = (drawer: string) => /:project: \[\[id:([^\]]+)\]\[([^\]]+)\]\]/.exec(drawer)

/** Launch's project made by `New "Mercury"` in a field with no search; its id. */
async function newMercury(ws: Workspace): Promise<string> {
  const { page } = ws
  await startProjectValue(page)
  await page.keyboard.type('Mercury')
  await expect(popup(page).locator('.mention-autocomplete-create')).toHaveText('+ New "Mercury"')
  await page.keyboard.press('Enter')
  await expect(valueText(page)).toHaveText('Mercury')
  await expect.poll(() => named(launchDrawer(ws))?.[2]).toBe('Mercury')
  return present(present(named(launchDrawer(ws)))[1])
}

test('Values · Nodes writes its search to build, lists what it finds, and survives a restart', async () => {
  const ws = await launchWith(workspace('text'))
  let page = ws.page
  try {
    await openDefinition(page)
    // Writing in a field is one type: the Type row names no Search result.
    await typeRow(page).locator('.settings-row-value').first().click()
    await expect(page.locator('.settings-popover .settings-popover-item')).toHaveText(['Free', 'Number', 'Date', 'Boolean'])
    await page.keyboard.press('Escape')
    await expect(page.locator('.settings-popover')).toHaveCount(0)
    expect(await settingsRowLabels(page)).toEqual(expect.arrayContaining(['Type', 'Values', 'Suggest saved', 'Default']))
    await valuesRow(page).locator('.settings-row-value').first().click()
    await expect(page.locator('.settings-popover .settings-popover-item')).toHaveText(['Freeform', 'Fixed options', 'Nodes'])
    await page.locator('.settings-popover').getByText('Nodes', { exact: true }).click()
    // An empty search under the definition, its panel open: no tag asked
    // for, and until it has a clause any node is a value.
    await expect(page.locator('.search-setup-actions')).toBeVisible()
    await expect(typeRow(page).locator('.settings-row-value')).toHaveText(['Free'])
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Nodes'])
    // The search says what the cell offers: Suggest saved and Default go.
    const afterNodes = await settingsRowLabels(page)
    expect(afterNodes).toEqual(expect.arrayContaining(['Type', 'Values']))
    expect(afterNodes).not.toContain('Suggest saved')
    expect(afterNodes).not.toContain('Default')
    // Free is the type a load assumes, so the drawer leaves it out (leaner files, 2026-11-25).
    await expect.poll(() => projectDef(ws)).toMatch(/:MULTI: false\n:VALUES: nodes\n/)
    await expect.poll(() => projectDef(ws)).not.toMatch(/:TYPE:/)
    await expect.poll(() => projectDef(ws)).toMatch(/:KIND: search\n/)

    // One step takes the choice and its search back, and one puts both again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Freeform'])
    await expect.poll(() => projectDef(ws)).not.toMatch(/:VALUES: nodes\n/)
    await expect.poll(() => projectDef(ws)).not.toMatch(/:KIND: search\n/)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Nodes'])
    // Free is the type a load assumes, so the drawer leaves it out (leaner files, 2026-11-25).
    await expect.poll(() => projectDef(ws)).toMatch(/:MULTI: false\n:VALUES: nodes\n/)
    await expect.poll(() => projectDef(ws)).not.toMatch(/:TYPE:/)
    await expect.poll(() => projectDef(ws)).toMatch(/:KIND: search\n/)
    await expect(page.locator('.search-setup-actions')).toBeVisible()

    // A tag clause, built in the panel as in any search.
    await page.locator('.search-setup-actions button', { hasText: '+ Tag' }).click()
    const clause = page.locator('.search-clause-tag').last()
    await clause.locator('.search-clause-add-value').click()
    await page.locator('.picker-popover .picker-item', { hasText: /^project$/ }).click()
    await page.keyboard.press('Escape')
    await expect.poll(() => projectDef(ws)).toMatch(TAGGED_UNDER_DEF)

    // The cell lists the #project nodes only.
    await startProjectValue(page)
    await expect(popup(page).locator('.mention-autocomplete-item')).toHaveText(['Gemini', 'Apollo'])
    await page.keyboard.type('gem')
    await expect(popup(page).locator('.mention-autocomplete-item')).toHaveText(['Gemini'])
    await page.keyboard.press('Enter')
    await expect(valueText(page)).toHaveText('Gemini')
    await expect.poll(() => launchDrawer(ws)).toMatch(/:project: \[\[id:tv000000-0000-4000-a000-000000000021\]\[Gemini\]\]/)
    // The value leads to its node: a double-click on its bullet hoists it.
    await projectCell(page).locator('.property-field-values .outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Gemini')

    page = await ws.reopen()
    await openDefinition(page)
    await expect(typeRow(page).locator('.settings-row-value')).toHaveText(['Free'])
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText(['Nodes'])
    // The search came back with its clause, under the definition.
    await expect.poll(() => projectDef(ws)).toMatch(TAGGED_UNDER_DEF)
  } finally {
    await ws.close()
  }
})

/** The id of the search one level under the definition. */
const searchIdOf = (def: string) => /^\*+ *\n:PROPERTIES:\n:ID: (\S+)\n(?:.*\n)*?:KIND: search\n/m.exec(def)?.[1] ?? null

// The Inbox, 2026-11-24: the search Nodes adds "sticks when i change the
// Value back to Freeform". The answer of 2026-11-25: kept, hidden. It stays
// in the file under the field, hidden while Values isn't Nodes, and comes
// back with its query when Nodes does.
test('Values off Nodes hides the search Nodes made, and Nodes brings the same one back with its query, on the row and on the page', async () => {
  const ws = await launchWith(workspace('text'))
  const { page } = ws
  const pick = async (choice: string) => {
    await valuesRow(page).locator('.settings-row-value').first().click()
    await page.locator('.settings-popover').getByText(choice, { exact: true }).click()
    await expect(valuesRow(page).locator('.settings-row-value')).toHaveText([choice])
  }
  try {
    await openDefinition(page)
    await pick('Nodes')
    await expect(page.locator('.search-setup-actions')).toBeVisible()
    await page.locator('.search-setup-actions button', { hasText: '+ Tag' }).click()
    await page.locator('.search-clause-tag').last().locator('.search-clause-add-value').click()
    await page.locator('.picker-popover .picker-item', { hasText: /^project$/ }).click()
    await page.keyboard.press('Escape')
    await expect.poll(() => projectDef(ws)).toMatch(TAGGED_UNDER_DEF)
    const searchId = searchIdOf(projectDef(ws))
    expect(searchId).not.toBeNull()
    const searchRow = page.locator(`.app-main .outline-item-row[data-row-block-id="${String(searchId)}"]`)
    await expect(searchRow).toHaveCount(1)

    // Freeform: hidden, and kept in the file under the field with its query.
    await pick('Freeform')
    await expect(searchRow).toHaveCount(0)
    await expect(page.locator('.search-setup-actions')).toHaveCount(0)
    await expect.poll(() => projectDef(ws)).not.toMatch(/:VALUES: nodes\n/)
    expect(projectDef(ws)).toMatch(TAGGED_UNDER_DEF)
    // Fixed options hides it too.
    await pick('Fixed options')
    await expect(searchRow).toHaveCount(0)
    // Nodes again: the same search, its query kept, and no second one.
    await pick('Nodes')
    await expect(searchRow).toHaveCount(1)
    await expect.poll(() => projectDef(ws)).toMatch(/:VALUES: nodes\n/)
    expect(searchIdOf(projectDef(ws))).toBe(searchId)
    expect(projectDef(ws).match(/:KIND: search\n/g)).toHaveLength(1)
    expect(projectDef(ws)).toMatch(TAGGED_UNDER_DEF)

    // The field's page: the same.
    await row(page, 'project').locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText(['project'])
    await expect(searchRow).toHaveCount(1)
    await pick('Freeform')
    await expect(searchRow).toHaveCount(0)
    await pick('Nodes')
    await expect(searchRow).toHaveCount(1)
    await expect.poll(() => projectDef(ws)).toMatch(/:VALUES: nodes\n/)
    expect(searchIdOf(projectDef(ws))).toBe(searchId)
    expect(projectDef(ws).match(/:KIND: search\n/g)).toHaveLength(1)
  } finally {
    await ws.close()
  }
})

test('a new name becomes a node with the search\'s tag, and undo takes it back', async () => {
  const ws = await launchWith(workspace('tagged-search'))
  const { page } = ws
  try {
    await startProjectValue(page)
    await page.keyboard.type('Mercury')
    await expect(popup(page).locator('.mention-autocomplete-create').locator('.property-name-suggestion-label')).toHaveText('+ New "Mercury"')
    await expect(popup(page).locator('.mention-autocomplete-create').locator('.property-name-suggestion-type')).toHaveText('+ #project')
    await page.keyboard.press('Enter')
    await expect(valueText(page)).toHaveText('Mercury')
    await expect.poll(() => libraryOf(ws)).toMatch(/^\*\*\* Mercury\s+:project:$/m)
    await expect.poll(() => launchDrawer(ws)).toMatch(/:project: \[\[id:[^\]]+\]\[Mercury\]\]/)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => org(ws)).not.toContain('Mercury')
  } finally {
    await ws.close()
  }
})

test('with no search, any node is a value, and a new name is a node that lives in its field', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    await startProjectValue(page)
    await page.keyboard.type('Rex')
    await expect(popup(page).locator('.mention-autocomplete-item').first()).toHaveText('Rex')
    await page.keyboard.press('Enter')
    await expect(valueText(page)).toHaveText('Rex')
    await expect.poll(() => launchDrawer(ws)).toMatch(/:project: \[\[id:tv000000-0000-4000-a000-000000000022\]\[Rex\]\]/)

    // Rex's one place is this field: the value is Rex himself, his text, and
    // Cmd+Shift+Backspace takes the value away (docs/plans/exact-clones.md).
    await valueText(page).first().click()
    await page.keyboard.press('ControlOrMeta+Shift+Backspace')
    await page.waitForTimeout(300)
    await projectCell(page).locator('.outline-item-add-row').first().click()
    await page.waitForTimeout(300)
    await page.keyboard.type('Mercury')
    await expect(popup(page).locator('.mention-autocomplete-create')).toHaveText('+ New "Mercury"')
    await page.keyboard.press('Enter')
    await expect(valueText(page)).toHaveText('Mercury')
    await expect.poll(() => launchDrawer(ws)).toMatch(/:project: \[\[id:[^\]]+\]\[Mercury\]\]/)
    // It lives in its field: the Library gains nothing, and its one place is no clone.
    expect(libraryOf(ws)).not.toMatch(/^\*\*\* Mercury/m)
    await expect(valueRow(page).locator('.outline-item-bullet[data-glyph="diamond"]')).toHaveCount(0)

    // Undo lands on an empty value in the cell, its caret back in it, as a
    // first pick's undo does in any field that keeps only a pick
    // (`pickValue`), and leaving the cell removes it: the field is empty, and
    // Mercury is gone with the step.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(valueText(page)).toHaveText('')
    await expect(valueText(page).first()).toBeFocused()
    await row(page, 'Launch').locator('.block-editor-input').first().click()
    await expect.poll(() => launchDrawer(ws)).not.toContain(':project:')
    expect(org(ws)).not.toContain('Mercury')
  } finally {
    await ws.close()
  }
})

// 01a20ee7-adb5: the undo of a first pick lands on an empty value, and a click
// elsewhere before the caret is back in the cell must not leave it in the file.
test('undoing a first pick, then clicking elsewhere before the caret returns, leaves no empty value', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    await newMercury(ws)
    // Undo and the click land in one task: the click is the first thing the
    // page sees after the undo's keys, before the value's row has remounted.
    await page.evaluate(() => {
      const holder = [...document.querySelectorAll<HTMLElement>('.outline-item-row')]
        .find(r => r.querySelector('.block-editor-input')?.textContent === 'Launch')
      const editor = holder?.querySelector<HTMLElement>('.block-editor-input')
      if (!editor) throw new Error('no Launch row')
      const mac = navigator.platform.includes('Mac')
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }))
      editor.focus()
    })
    await page.waitForTimeout(1500)
    await expect(valueText(page)).toHaveCount(0)
    // The field is empty and the file holds no value for it: before the fix it
    // held `****** ` under Launch's `project`, an empty heading, and the
    // index a value pointing at that block.
    await expect.poll(() => launchDrawer(ws)).not.toContain(':project:')
    expect(org(ws)).not.toContain('Mercury')
    const text = org(ws)
    const launch = present(text.slice(text.indexOf(':ID: tv000000-0000-4000-a000-000000000010')).split(/^\*\*\* /m)[0])
    expect(launch).not.toMatch(/^\*+ $/m)
  } finally {
    await ws.close()
  }
})

// The same, with the click on no row: the caret is on no row and the focus
// keeper, which a click suspends, never brings it back to the cell.
test('undoing a first pick, then clicking on no row before the caret returns, leaves no empty value', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    await newMercury(ws)
    await page.evaluate(() => {
      const mac = navigator.platform.includes('Mac')
      const active = document.activeElement as HTMLElement | null
      active?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }))
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      active?.blur()
    })
    await page.waitForTimeout(1500)
    await expect(valueText(page)).toHaveCount(0)
    await expect.poll(() => launchDrawer(ws)).not.toContain(':project:')
    expect(org(ws)).not.toContain('Mercury')
    const text = org(ws)
    const launch = present(text.slice(text.indexOf(':ID: tv000000-0000-4000-a000-000000000010')).split(/^\*\*\* /m)[0])
    expect(launch).not.toMatch(/^\*+ $/m)
  } finally {
    await ws.close()
  }
})

// 01a2170f-8288: the same undo, with the cell unmounting inside the 250 ms the
// cell waits before it removes the value (the page changes), so its timer
// never runs.
test('undoing a first pick, then opening another page within 250 ms, leaves no empty value', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    await newMercury(ws)
    // The Library sits in the sidebar's fold: open it before the undo.
    const item = page.locator('.sidebar-folded .sidebar-item-label', { hasText: 'Library' })
    if ((await item.count()) === 0) await page.locator('.sidebar-fold-toggle').click()
    await expect(item.first()).toBeVisible()
    await page.evaluate(async () => {
      const mac = navigator.platform.includes('Mac')
      const active = document.activeElement as HTMLElement | null
      active?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }))
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      active?.blur()
      // The undo lands and the cell mounts on the empty value; the page then
      // changes well inside the cell's 250 ms.
      await new Promise(r => setTimeout(r, 120))
      const lib = [...document.querySelectorAll<HTMLElement>('.sidebar-folded .sidebar-item-label')].find(e => e.textContent?.includes('Library'))
      if (!lib) throw new Error('no Library item')
      lib.click()
    })
    await page.waitForTimeout(1500)
    await expect.poll(() => launchDrawer(ws)).not.toContain(':project:')
    expect(org(ws)).not.toContain('Mercury')
    const text = org(ws)
    const launch = present(text.slice(text.indexOf(':ID: tv000000-0000-4000-a000-000000000010')).split(/^\*\*\* /m)[0])
    expect(launch).not.toMatch(/^\*+ $/m)
  } finally {
    await ws.close()
  }
})

// Step 10: a value that is its node's only place is the node, renamed in its cell.
test('a node made in a cell is renamed in place and kept', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    const id = await newMercury(ws)
    await valueText(page).first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' II')
    await row(page, 'Launch').locator('.block-editor-input').first().click()
    await expect(valueText(page)).toHaveText('Mercury II')
    await expect.poll(() => named(launchDrawer(ws))).toEqual(expect.arrayContaining([id, 'Mercury II']))

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => named(launchDrawer(ws))).toEqual(expect.arrayContaining([id, 'Mercury']))
  } finally {
    await ws.close()
  }
})

test('a second node picks the one made in the first, and its last value sends it to the Trash', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    const id = await newMercury(ws)
    await page.keyboard.press('Escape')
    await startProjectValue(page, 'Liftoff', 1)
    await page.keyboard.type('Merc')
    // The list answers 150 ms after the last key (`useSearchBlocksRead`), and
    // an Enter before it picks nothing: Enter picks the highlighted row.
    await expect(popup(page).locator('.mention-autocomplete-item--selected')).toHaveText('Mercury')
    await page.keyboard.press('Enter')
    await expect.poll(() => named(liftoffDrawer(ws))?.[1]).toBe(id)
    // Two places: a clone in both.
    await expect(valueRow(page, 0).locator('.outline-item-bullet[data-glyph="diamond"]')).toHaveCount(1)
    await expect(valueRow(page, 1).locator('.outline-item-bullet[data-glyph="diamond"]')).toHaveCount(1)

    // Backspace twice on the second value's pill removes it.
    await valueRow(page, 1).locator('.clone-pill').first().click()
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await expect.poll(() => liftoffDrawer(ws)).not.toContain(':project:')
    expect(trashText(ws)).not.toContain(id)

    // The first, now its one place again, goes too: the node goes to the Trash.
    await valueText(page, 0).first().click()
    await page.keyboard.press('ControlOrMeta+Shift+Backspace')
    await expect.poll(() => launchDrawer(ws)).not.toContain(':project:')
    await expect.poll(() => trashText(ws)).toContain(`:ID: ${id}`)
  } finally {
    await ws.close()
  }
})

// An Enter within 150 ms of the last key waits for the list to answer for the
// typed text, then picks: a fast name and Enter is not lost (01a20ee7).
test('a name and Enter typed at once pick the node the name finds', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    await startProjectValue(page)
    await page.keyboard.type('Gemini')
    await page.keyboard.press('Enter')
    await expect(valueText(page)).toHaveText('Gemini')
    await expect.poll(() => named(launchDrawer(ws))?.[1]).toBe('tv000000-0000-4000-a000-000000000021')
  } finally {
    await ws.close()
  }
})

test('an Enter before the list answers never picks a row found for older text', async () => {
  // "Re" finds Rex and Car Rental, in one order or the other: one of the two
  // endings below picks a stale first row when the list is not waited for.
  for (const [ending, id] of [['x', 'tv000000-0000-4000-a000-000000000022'], ['n', 'tv000000-0000-4000-a000-000000000023']] as const) {
    const ws = await launchWith(workspace('any-node'))
    const { page } = ws
    try {
      await startProjectValue(page)
      await page.keyboard.type('Re')
      await expect(popup(page).locator('.mention-autocomplete-item')).toHaveCount(2)
      await page.keyboard.type(ending)
      await page.keyboard.press('Enter')
      await expect.poll(() => named(launchDrawer(ws))?.[1]).toBe(id)
    } finally {
      await ws.close()
    }
  }
})

test('a search that asks for no tag offers no new node', async () => {
  const ws = await launchWith(workspace('untagged-search'))
  const { page } = ws
  try {
    await startProjectValue(page)
    await page.keyboard.type('Mercury')
    await page.waitForTimeout(400)
    await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a node outside the search is listed with the tag a pick gives it, and @ opens no mention list', async () => {
  const ws = await launchWith(workspace('tagged-search'))
  const { page } = ws
  const rexHeading = () => (libraryOf(ws).split('*** Rex')[1] ?? '').split('\n')[0]
  try {
    await startProjectValue(page)
    // Rex is a #client, outside the search. `@` is typed out of habit: the
    // field's list is the picker here, and the name is what follows it.
    await page.keyboard.type('@Re')
    // Only a node whose text starts with what was typed: Car Rental holds
    // "Re" in its second word, and isn't offered (the answer of 2026-11-13).
    const outside = popup(page).locator('.mention-autocomplete-item')
    await expect(outside.locator('.property-name-suggestion-label')).toHaveText(['Rex'])
    await expect(outside.locator('.property-name-suggestion-type')).toHaveText(['+ #project'])
    // New says the tag too, as the outside node does; it comes first, and
    // the highlight starts on it, the field having no match of its own.
    await expect(popup(page).locator('.mention-autocomplete-create .property-name-suggestion-label')).toHaveText('+ New "Re"')
    await expect(popup(page).locator('.mention-autocomplete-create .property-name-suggestion-type')).toHaveText('+ #project')
    await expect(page.locator('.mention-autocomplete-create', { hasText: '+ Create' })).toHaveCount(0)
    await expect(popup(page).locator('button').first()).toHaveClass(/mention-autocomplete-create/)
    await expect(popup(page).locator('.mention-autocomplete-create.mention-autocomplete-item--selected')).toHaveCount(1)

    // A node outside is reached by the arrows alone: Enter never tags one unasked.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(valueText(page)).toHaveText('Rex')
    await expect.poll(() => launchDrawer(ws)).toMatch(/:project: \[\[id:tv000000-0000-4000-a000-000000000022\]\[Rex\]\]/)
    await expect.poll(rexHeading).toMatch(/\s:(client:project|project:client):$/)

    // One step: the tag and the pick go together.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => launchDrawer(ws)).not.toContain('[Rex]]')
    await expect.poll(rexHeading).toMatch(/\s:client:$/)
  } finally {
    await ws.close()
  }
})

test('the block whose field it is is not offered as its own value', async () => {
  const ws = await launchWith(workspace('tagged-search'))
  const { page } = ws
  try {
    await startProjectValue(page)
    // Launch holds the field, and finds itself by name.
    await page.keyboard.type('Lau')
    await expect(popup(page).locator('.mention-autocomplete-create').locator('.property-name-suggestion-label')).toHaveText('+ New "Lau"')
    await expect(popup(page).locator('.mention-autocomplete-create').locator('.property-name-suggestion-type')).toHaveText('+ #project')
    // No row offers it: not as a result, nor as a node outside the search.
    await expect(popup(page).locator('.mention-autocomplete-item')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('with no search, the block whose field it is is not offered as you type its name', async () => {
  const ws = await launchWith(workspace('any-node'))
  const { page } = ws
  try {
    await startProjectValue(page)
    // Launch holds the field, and its name starts with what is typed.
    await page.keyboard.type('Lau')
    await expect(popup(page).locator('.mention-autocomplete-create')).toHaveText('+ New "Lau"')
    await expect(popup(page).locator('.mention-autocomplete-item', { hasText: /^Launch$/ })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

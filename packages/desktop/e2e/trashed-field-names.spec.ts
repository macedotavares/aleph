// Fields in the Trash (docs/plans/trashed-field-names.md). A list sorted by a field kept its sort while the field sat
// in the Trash, but the files named the field by nothing: the next open dropped the sort, and Restore brought it back
// to a list in your order (backlog #1376). A field back from the Trash under a name a live field took meanwhile left
// two fields of one name; it takes the next free name (backlog #1375). A field in the Trash kept its name on the rows
// that held it, so a new field of that name was refused on them (backlog #1374).

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const FRUIT = 'f1376000-0000-4000-a000-000000000001'
const STATUS = 'f1376000-0000-4000-a000-000000000010'
const PEAR = 'f1376000-0000-4000-a000-000000000002'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Fruit
${drawer(FRUIT)}**** Pear
${drawer(PEAR, ':status: Ripe\n')}**** Apple
${drawer('f1376000-0000-4000-a000-000000000003')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(STATUS, ':TYPE: free\n')}`

interface Invoke {
  aleph: { invoke: (c: string, a: unknown) => Promise<unknown> }
}

async function invoke(page: Page, channel: string, args: unknown): Promise<unknown> {
  return page.evaluate(([c, a]) => (window as Window & Invoke).aleph.invoke(c, a), [channel, args] as const)
}

/** Fruit's view chip, with its list open under it in the Notebook. */
async function fruitChip(page: Page) {
  await gotoSection(page, 'Notebook')
  const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${FRUIT}"]`).first()
  await expect(row).toBeVisible()
  await row.locator('.outline-item-bullet').first().click()
  return page.locator(`.outline-item:has(> .outline-item-row[data-row-block-id="${FRUIT}"]) > .outline-item-children .row-view .view-chip`).first()
}

test('a list sorted by a field in the Trash keeps its sort across a relaunch, and Restore shows it', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await invoke(ws.page, 'set_block_view', {
      blockId: FRUIT,
      view: { sort: { by: 'field', propertyId: STATUS, desc: false }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false },
    })
    await expect(await fruitChip(ws.page)).toHaveText('status ↑')
    await invoke(ws.page, 'trash_block', { blockId: STATUS })
    await expect.poll(() => workspaceText(ws.dir)).toContain(`:SORT: field prop@${STATUS}\n`)
    const page = await ws.relaunch()
    expect(ws.lastOpen()).toBe('kept')
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('.trash-empty')).toBeVisible()
    await expect(await fruitChip(page)).toHaveText('status ↑')
  } finally {
    await ws.close()
  }
})

/** A row of the Properties section, by its name. */
const propertyRow = (page: Page, name: string) =>
  page.locator('.app-main .outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^${name}$`) }) })

test('a field back from the Trash under a name a live field took comes back as the next free name', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await invoke(ws.page, 'trash_block', { blockId: STATUS })
    await invoke(ws.page, 'create_property_definition', { name: 'status', propType: 'free', multi: false })
    await gotoSection(ws.page, 'Trash')
    const entry = ws.page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(ws.page.locator('.trash-empty')).toBeVisible()
    await gotoSection(ws.page, 'Properties')
    await expect(propertyRow(ws.page, 'status')).toHaveCount(1)
    await expect(propertyRow(ws.page, 'status 2')).toHaveCount(1)
    await expect.poll(() => workspaceText(ws.dir)).toContain(`*** status 2\n:PROPERTIES:\n:ID: ${STATUS}\n`)
  } finally {
    await ws.close()
  }
})

test('a new field of the name of one in the Trash takes a value on a row that held it, and both stay across a relaunch', async () => {
  const ws = await launchWith(SOURCE)
  try {
    await invoke(ws.page, 'trash_block', { blockId: STATUS })
    const made = (await invoke(ws.page, 'create_property_definition', { name: 'status', propType: 'free', multi: false })) as { id: string }
    const field = { id: 'f1374000-0000-4000-a000-000000000001', blockId: PEAR, propertyId: made.id }
    await invoke(ws.page, 'add_property_value', { field, value: 'Sweet', refBlockId: null })
    await expect.poll(() => workspaceText(ws.dir)).toContain(`[[id:${made.id}][status]]`)
    expect(workspaceText(ws.dir)).toContain(`[[id:${STATUS}][status]]`)
    const page = await ws.relaunch()
    expect(ws.lastOpen()).toBe('kept')
    await gotoSection(page, 'Trash')
    const entry = page.locator('.trash-entry')
    await expect(entry).toHaveCount(1)
    await entry.getByRole('button', { name: 'Restore' }).click()
    await expect(page.locator('.trash-empty')).toBeVisible()
    await gotoSection(page, 'Properties')
    await expect(propertyRow(page, 'status')).toHaveCount(1)
    await expect(propertyRow(page, 'status 2')).toHaveCount(1)
    await expect.poll(() => workspaceText(ws.dir)).toContain(`[[id:${STATUS}][status 2]]`)
  } finally {
    await ws.close()
  }
})

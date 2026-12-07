// Fields in the Trash (docs/plans/trashed-field-names.md). A list sorted by a field kept its sort while the field sat
// in the Trash, but the files named the field by nothing: the next open dropped the sort, and Restore brought it back
// to a list in your order (backlog #1376).

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-12-07 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const FRUIT = 'f1376000-0000-4000-a000-000000000001'
const STATUS = 'f1376000-0000-4000-a000-000000000010'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Fruit
${drawer(FRUIT)}**** Pear
${drawer('f1376000-0000-4000-a000-000000000002')}**** Apple
${drawer('f1376000-0000-4000-a000-000000000003')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(STATUS, ':TYPE: free\n')}`

interface Invoke {
  aleph: { invoke: (c: string, a: unknown) => Promise<void> }
}

async function invoke(page: Page, channel: string, args: unknown): Promise<void> {
  await page.evaluate(([c, a]) => (window as Window & Invoke).aleph.invoke(c, a), [channel, args] as const)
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

// A node's values in the file as its Properties outline
// (docs/plans/fields-as-rows.md, Part 2, Verification 2): a value is a
// heading with its own times, which every read keeps; a property's heading
// writes its field's name, which a rename's catch-up brings to every holder.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { lineEndKey, selectToLineStartKey } from './line-keys.js'
import { writtenValues } from '../test-support/org-text.js'

const STAMP = '[2026-01-05 Mon 09:00]'
const d = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const DRAFT = 'po000000-0000-4000-a000-000000000001'
const VALUE = 'po000000-0000-4000-a000-000000000002'
const STATUS = 'po000000-0000-4000-a000-000000000003'
/** When the value was typed, before this run: an edit now is another minute. */
const VALUE_MADE = '[2026-01-05 Mon 09:30]'

const ORG = `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Draft
${d(DRAFT)}**** Properties
:PROPERTIES:
:KIND: properties
:END:
***** status
:PROPERTIES:
:PROPERTY: ${STATUS}
:END:
****** Waiting on Joana
:PROPERTIES:
:ID: ${VALUE}
:CREATED: ${VALUE_MADE}
:END:
** Properties
${d('00000000-0000-0000-0000-000000000005')}*** status
${d(STATUS, ':TYPE: free\n:MULTI: false\n')}`

/** The value's drawer, as the file holds it. */
const valueDrawer = (text: string) => {
  const at = text.indexOf(`:ID: ${VALUE}\n`)
  return at === -1 ? '' : text.slice(at, text.indexOf(':END:', at))
}

const rowOf = (page: Page, text: RegExp) =>
  page.locator('.outline-item-row').filter({ has: page.locator('.block-editor-input', { hasText: text }) }).first()

/** Draft's value of status, in its Properties table, which its bullet opens under it on Home. */
const statusValue = (page: Page) => page.locator('.property-table .block-editor-input', { hasText: /^Waiting on Joana/ }).first()

async function openDraft(page: Page) {
  await gotoSection(page, 'Notebook')
  await rowOf(page, /^Draft/).locator('.outline-item-bullet').first().click()
  await expect(statusValue(page)).toBeVisible()
}

test('a value edited keeps its edit time through a rebuild of the index from the files', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await openDraft(page)
    await expect(statusValue(page)).toHaveText('Waiting on Joana')
    await statusValue(page).click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' and Rui')
    await page.keyboard.press('Escape')

    // The value is its node's heading in Draft's outline, its edit's time beside its making's.
    await expect.poll(() => writtenValues(workspaceText(ws.dir), DRAFT)).toEqual([
      { property: 'status', definition: STATUS, title: 'Waiting on Joana and Rui', id: VALUE },
    ])
    await expect.poll(() => valueDrawer(workspaceText(ws.dir))).toContain(':UPDATED: ')
    const edited = valueDrawer(workspaceText(ws.dir))
    expect(edited).toContain(`:CREATED: ${VALUE_MADE}\n`)

    // A rebuild from the files reads the value's times from its heading; an
    // edit to its holder after it writes them back as they were.
    const again = await ws.reopen()
    await gotoSection(again, 'Notebook')
    const draft = rowOf(again, /^Draft$/).locator('.block-editor-input').first()
    await draft.click()
    await again.keyboard.press(lineEndKey)
    await again.keyboard.type(', second pass')
    await again.keyboard.press('Escape')
    await expect.poll(() => workspaceText(ws.dir)).toContain('* Draft, second pass\n')
    expect(valueDrawer(workspaceText(ws.dir))).toBe(edited)
  } finally {
    await ws.close()
  }
})

test('a property renamed writes its field at once, and its holders\' headings catch up', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Properties')
    const status = rowOf(page, /^status$/).locator('.block-editor-input').first()
    await status.click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press(selectToLineStartKey)
    await page.keyboard.type('stage')
    await page.keyboard.press('Escape')

    // The field's own heading takes the name; Draft's property heading follows
    // once the writes pause, its link naming the field throughout, and
    // its value as it was.
    await expect.poll(() => workspaceText(ws.dir)).toMatch(new RegExp(`^\\*+ stage\n:PROPERTIES:\n:ID: ${STATUS}\n`, 'mu'))
    await expect.poll(() => writtenValues(workspaceText(ws.dir), DRAFT)).toEqual([
      { property: 'stage', definition: STATUS, title: 'Waiting on Joana', id: VALUE },
    ])
    expect(workspaceText(ws.dir)).not.toMatch(/^\*+ status$/mu)
  } finally {
    await ws.close()
  }
})

// What a shared node takes no change to yet (docs/plans/shared-node.md, D41; backlog #2195): the
// window offers none of it, or says why before anything is typed. Filed of a property added in a
// shared node: its bullet came, its value took no typing, and it was gone at the next visit.
// Ana's copy alone, on a relay, her node shared by a link nobody has used. Every name is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { SHARED_NOT_YET } from '@aleph/shared'
import { drawer, heading } from '../test-support/org-headings.js'
import {
  CALL,
  FERRY,
  MAIN,
  TRIP,
  closeShare,
  makeIdentity,
  rowEditor,
  rowText,
  selectIn,
  shareTrip,
  sharingEnv,
  showTrip,
  startRelay,
  takeHandle,
  tripRow,
  typeAt,
} from './shared-node-support.js'
import { launchWith } from './workspace.js'

const PORT = 'cc000000-0000-4000-a000-0000000000b1'
const LEAVES = 'cc000000-0000-4000-a000-0000000000b2'
const COST = 'cc000000-0000-4000-a000-0000000000b3'
const OWN = '7a000000-0000-4000-8000-000000000006'
const field = (name: string, id: string) => `***** [[ref:${id}][${name}]]\n`
const values = ':port: East quay\n:leaves: <2026-12-01 Tue>\n'

/** "Trip plan" and "Garden jobs", each tagged #trip, with a port and a date and an empty cost; "Garden jobs" stays Ana's own. */
const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Notebook
${drawer('00000000-0000-0000-0000-000000000008')}*** Trip plan :trip:
${drawer(TRIP, values)}${heading(4, 'Book the ferry', FERRY)}Before noon.
${heading(4, 'Call the harbour office', CALL)}*** Garden jobs :trip:
${drawer(OWN, values)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** trip
**** Fields
${drawer('cc000000-0000-4000-a000-000000000001', ':KIND: fields\n')}${field('port', PORT)}${field('leaves', LEAVES)}${field('cost', COST)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}${heading(3, 'port', PORT, ':TYPE: free\n:MULTI: false\n')}${heading(3, 'leaves', LEAVES, ':TYPE: date\n:MULTI: false\n')}${heading(3, 'cost', COST, ':TYPE: free\n:MULTI: false\n')}`

const toast = (page: Page) => page.getByText(SHARED_NOT_YET)
/** The toast says why, and is gone before the next gesture asks for it again. */
async function saysWhy(page: Page): Promise<void> {
  await expect(toast(page)).toBeVisible()
  await expect(toast(page)).toHaveCount(0, { timeout: 15_000 })
}
const menuOf = async (page: Page, id: string): Promise<string[]> => {
  await rowEditor(page, id).click({ button: 'right' })
  const menu = page.locator('.block-context-menu')
  await expect(menu).toBeVisible()
  const entries = await menu.locator('.block-context-menu-item:not(:disabled) .block-context-menu-label').allInnerTexts()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  return entries
}

test('a shared node offers nothing it can’t keep: its properties read, its menu has text alone, and a tag, a note and a value say why', async () => {
  test.setTimeout(180_000)
  const relay = await startRelay()
  const ws = await launchWith(TREE, { env: sharingEnv(relay) })
  try {
    const { page } = ws
    await makeIdentity(page)
    await takeHandle(page, relay, 'ana')
    await shareTrip(page)
    await closeShare(page)
    await showTrip(page)
    await expect(rowEditor(page, FERRY)).toHaveAttribute('data-shared', 'bound', { timeout: 30_000 })

    // The menus: the node, a row in it, and Ana's own node beside it.
    const [node, row, own] = [await menuOf(page, TRIP), await menuOf(page, FERRY), await menuOf(page, OWN)]
    for (const entry of ['Add tag', 'Add property…', 'Add checkbox', 'Icon…', 'Turn into search node']) {
      expect(own).toContain(entry)
      expect(node).not.toContain(entry)
      expect(row).not.toContain(entry)
    }
    expect(node).toContain('Move to…')
    // A row inside it is moved as a drag moves it, and Duplicate says why it waits (SN2 step 5, `shared-node-rows.spec.ts`).
    expect(row).toEqual(expect.arrayContaining(['Move to…', 'Duplicate']))
    // Delete stays on both: a row of the node goes for everyone, and the node itself says why it stays (backlog #2229).
    for (const entries of [node, row]) expect(entries).toContain('Delete block')
    for (const entries of [node, row]) expect(entries).toEqual(expect.arrayContaining(['Copy link', 'History']))

    // A tag typed: no list, the reason once, and the # stays text.
    const end = 'Call the harbour office'.length
    await typeAt(page, CALL, end, ' #tr')
    await expect(toast(page)).toBeVisible()
    await expect(page.locator('.mention-autocomplete')).toHaveCount(0)
    expect(await rowText(page, CALL)).toBe('Call the harbour office #tr')
    await expect(toast(page)).toHaveCount(0, { timeout: 15_000 })

    // The note it had is read: opening it says why, and it takes no key.
    await selectIn(page, FERRY, 0)
    await page.keyboard.press('Alt+Enter')
    await saysWhy(page)
    const note = page.locator(`${MAIN} [data-note-for="${FERRY}"]`)
    await note.click()
    await page.keyboard.type('x')
    await expect(note).toHaveValue('Before noon.')
    await saysWhy(page)

    // The properties: their values, no way to add one, and a press on one says why.
    const fields = tripRow(page).locator('xpath=..').locator('.block-properties-item').first()
    if ((await fields.locator('.property-table').count()) === 0) await fields.locator('.disclosure-toggle').click()
    const port = fields.locator(`[data-field-property-id="${PORT}"]`)
    await expect(port).toContainText('East quay')
    await expect(fields.getByText('Add property')).toHaveCount(0)
    await expect(fields.getByText('+ cost')).toHaveCount(0)
    await port.getByText('East quay').click()
    await page.keyboard.type('x')
    await expect(port).toContainText('East quay')
    await expect(port).not.toContainText('x')
    await saysWhy(page)
    await fields.locator(`[data-field-property-id="${LEAVES}"] .date-property-trigger`).first().click()
    await expect(page.locator('.calendar-date-picker')).toHaveCount(0)
    await saysWhy(page)
  } finally {
    await ws.close()
    await relay.stop()
  }
})

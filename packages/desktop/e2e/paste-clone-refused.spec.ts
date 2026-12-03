// Paste as Clones (Shift+Cmd+V) of an address into an empty row, refused
// because the node it names is under that row's parent already
// (macedotavares/aleph-backlog#1293): the paste lands nothing, so the empty
// row stays where it is, holding the address the editor wrote into it, and
// undo walks back through the row's own steps (the address, then the row's
// making). The step a refused paste would leave empty is held by
// history/paste-step.test.ts: the window writes the address inside the same
// step, so no key shows its absence.
//
// Paste as Clones is clicked in the Edit menu, as the OS does with its key:
// Playwright's keys reach the page alone.

import { expect, test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-12-03 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const TARGET = 'pc000000-0000-4000-a000-000000000001'
const address = (id: string) => `aleph://id/${id}`

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Trips
${drawer('pc000000-0000-4000-a000-000000000006')}**** Lisbon trip
${drawer(TARGET)}**** Porto trip
${drawer('pc000000-0000-4000-a000-000000000002')}`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
const texts = (page: Page) =>
  page.locator('.app-main .outline-item-row .block-editor-input').evaluateAll((els) => els.map((el) => el.textContent.replace(/\u200B/g, '')))

/** A menu item's click, as the OS sends it for the item's key. */
async function clickMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, l) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === l) return item
        const inner = item.submenu ? find(item.submenu.items) : undefined
        if (inner) return inner
      }
      return undefined
    }
    const item = find(Menu.getApplicationMenu()?.items ?? [])
    if (!item) throw new Error(`no menu item ${l}`)
    ;(item as unknown as { click: () => void }).click()
  }, label)
}

test('a refused Shift+Cmd+V of an address into an empty row leaves the row and its address, and undo walks back through them', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    // An empty row made by Enter after Porto trip.
    await page
      .locator('.block-editor-input', { hasText: /^Trips$/ })
      .first()
      .click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    const porto = page.locator('.block-editor-input', { hasText: /^Porto trip$/ }).first()
    await porto.click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect.poll(() => texts(page).then((t) => t.at(-1))).toBe('')
    await page.waitForTimeout(400)
    const before = await texts(page)

    // Porto trip's address, into the empty row under Trips: Porto trip is
    // under Trips already, so its clone can't land.
    await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), address(TARGET))
    await clickMenu(app, 'Paste as Clones')
    await page.waitForTimeout(800)
    // The row stays, holding the address the editor wrote into it.
    expect(await texts(page)).toEqual([...before.slice(0, -1), address(TARGET)])
    await expect.poll(() => org(ws.dir)).toContain(`**** Porto trip\n**** ${address(TARGET)}\n`)
    expect(org(ws.dir)).not.toContain('[[ref:')

    // The first Cmd+Z takes the address the row was given, and the row is empty again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => (await texts(page)).at(-1)).toBe('')
    expect(await texts(page)).toEqual(before)
    await expect.poll(() => org(ws.dir)).toContain('**** Porto trip\n**** \n')
    expect(org(ws.dir)).not.toContain(address(TARGET))

    // The second takes the row's making.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => texts(page)).toEqual(before.slice(0, -1))
    await expect.poll(() => org(ws.dir)).not.toContain('**** \n')
  } finally {
    await ws.close()
  }
})

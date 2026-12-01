// A node's other names, end to end (docs/plans/other-names.md).
//
// A rename typed in a row relabels the mentions once, when the edit ends, so
// a label of the user's own that the typing passed through stays. Other
// names are added from the row menu, shown under the page's title as "Also",
// found by the @ menu, which writes the name typed toward, and Make main
// swaps one with the text, leaving every mention as it was. A link's label
// becomes one of its target's names from "Edit label".

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-10-06 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const MARTA = 'ac000000-0000-4000-a000-000000000001'
const DINNER = 'ac000000-0000-4000-a000-000000000002'
const CALLED = 'ac000000-0000-4000-a000-000000000003'
const TODAY = 'ac000000-0000-4000-a000-000000000004'

/** "marta" in the Library; on Home, a mention by her name, one labelled by hand, and a row to type in. */
const org = (martaDrawer = '') => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Jantar com [[id:${MARTA}][marta]] hoje
${drawer(DINNER)}*** Liguei à [[id:${MARTA}][Marta]]
${drawer(CALLED)}*** Hoje
${drawer(TODAY)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** marta
${drawer(MARTA, martaDrawer)}`

const file = (ws: Workspace) => workspaceText(ws.dir)

const editor = (page: Page, id: string) => page.locator(`.block-editor-input[data-block-id="${id}"]`).first()
const rowOf = (page: Page, id: string) =>
  page.locator('.outline-item-row').filter({ has: editor(page, id) }).first()

/** Leave whatever is focused, and give the debounced writer time to save. */
async function settle(page: Page) {
  await page.mouse.click(1200, 900)
  await page.waitForTimeout(1500)
}

test('a rename typed in a row relabels once, and keeps a label typed by hand', async () => {
  const ws = await launchWith(org())
  const { page } = ws
  try {
    // The mentions are on Home, out of sight while she is renamed.
    await gotoSection(page, 'Library')
    await editor(page, MARTA).click()
    await page.keyboard.press('End')
    for (let i = 0; i < 'marta'.length; i++) await page.keyboard.press('Backspace')
    // Saves land while the name reads "Marta", the hand-made label's words.
    await page.keyboard.type('Marta', { delay: 40 })
    await page.waitForTimeout(700)
    await page.keyboard.type(' Tavares', { delay: 40 })
    await settle(page)

    const text = file(ws)
    expect(text).toContain('*** Marta Pereira\n')
    expect(text).toContain(`*** Jantar com [[id:${MARTA}][Marta Pereira]] hoje`)
    expect(text).toContain(`*** Liguei à [[id:${MARTA}][Marta]]`)
  } finally {
    await ws.close()
  }
})

// docs/plans/clones-pills-links.md: undo used to relabel backwards, so the
// mention that followed her other name took the old main name, and the other
// name the rename took stayed gone.
test('undo of a rename typed to one of her other names puts back every label, and the name', async () => {
  const ws = await launchWith(org(':ALIASES: Marta\n'))
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await editor(page, MARTA).click()
    await page.keyboard.press('End')
    for (let i = 0; i < 'marta'.length; i++) await page.keyboard.press('Backspace')
    await page.keyboard.type('Marta', { delay: 40 })
    await settle(page)
    expect(file(ws)).toContain(`*** Jantar com [[id:${MARTA}][Marta]] hoje`)
    expect(file(ws)).not.toContain(':ALIASES:')

    // Two steps: the typing, then the deleting. The first leaves her name
    // empty for a moment, and no label empties with it.
    await page.keyboard.press('ControlOrMeta+z')
    await settle(page)
    expect(file(ws)).not.toContain(`[[id:${MARTA}][]]`)
    await page.keyboard.press('ControlOrMeta+z')
    await settle(page)
    const text = file(ws)
    expect(text).toContain('*** marta\n')
    expect(text).toContain(':ALIASES: Marta\n')
    expect(text).toContain(`*** Jantar com [[id:${MARTA}][marta]] hoje`)
    expect(text).toContain(`*** Liguei à [[id:${MARTA}][Marta]]`)
  } finally {
    await ws.close()
  }
})

test('other names: set from the menu, shown as Also, and Make main keeps every mention', async () => {
  const ws = await launchWith(org())
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await editor(page, MARTA).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Other names…' }).click()
    const names = page.locator('.other-names-editor')
    await expect(names).toBeVisible()
    await expect(names.locator('.other-names-head')).toContainText('marta')
    await expect(page.getByLabel('Add another name')).toBeFocused()
    await page.keyboard.type('Sofi')
    await page.keyboard.press('Enter')
    await expect(names.getByLabel('Other name', { exact: true })).toHaveValue('Sofi')
    await page.keyboard.press('Escape')
    await expect(names).toHaveCount(0)
    await page.waitForTimeout(1500)
    expect(file(ws)).toContain(`:ID: ${MARTA}\n:CREATED: ${STAMP}\n:UPDATED: `)
    expect(file(ws)).toMatch(/:UPDATED: \[[^\]]+\]\n:ALIASES: Sofi\n/)

    // Her page says so, under the title.
    await rowOf(page, MARTA).locator('.outline-item-bullet').first().dblclick()
    const also = page.locator('.hoist-title-also')
    await expect(also).toHaveText('AlsoSofi')

    // Add her full name there, and make it the main one.
    await also.click()
    await expect(names).toBeVisible()
    await expect(page.getByLabel('Add another name')).toBeFocused()
    await page.keyboard.type('Marta Pereira')
    await page.keyboard.press('Enter')
    const lines = names.getByLabel('Other name', { exact: true })
    await expect(lines).toHaveCount(2)
    await expect(lines.nth(1)).toHaveValue('Marta Pereira')
    const full = names.locator('.other-names-row').nth(1)
    await full.hover()
    await full.locator('.other-names-make-main').click()
    await expect(page.locator('.hoist-title')).toHaveText('Marta Pereira')
    await expect(names.locator('.other-names-head')).toContainText('Marta Pereira')
    await page.keyboard.press('Escape')
    await expect(also).toHaveText('AlsoSofi·marta')
    await page.waitForTimeout(1500)

    let text = file(ws)
    expect(text).toContain('*** Marta Pereira\n')
    expect(text).toMatch(/:ALIASES: Sofi marta\n/)
    // Every mention as it was written.
    expect(text).toContain(`*** Jantar com [[id:${MARTA}][marta]] hoje`)
    expect(text).toContain(`*** Liguei à [[id:${MARTA}][Marta]]`)

    // Undo puts the names back the way they were.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator('.hoist-title')).toHaveText('marta')
    await expect(also).toHaveText('AlsoSofi·Marta Pereira')
    await page.waitForTimeout(1500)
    text = file(ws)
    expect(text).toMatch(/\*\*\* marta\n[^*]*:ALIASES: Sofi "Marta Pereira"\n/)
  } finally {
    await ws.close()
  }
})

test('the @ menu lists her once where her own name matches, and finds her by another name and writes that name', async () => {
  const ws = await launchWith(org(':ALIASES: Sofi Mãe\n'))
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await editor(page, TODAY).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' com @sof', { delay: 40 })
    const aside = page.locator('.mention-autocomplete-item').filter({ has: page.locator('.suggestion-row-aside') })
    // "marta" and Sofi both start with "sof": her own row alone (your answer of 2026-10-22).
    await expect(page.locator('.mention-autocomplete-item').first().locator('.suggestion-row-title')).toHaveText('marta')
    await expect(aside).toHaveCount(0)
    // A name only an other name holds offers its label, after her own row.
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
    await page.keyboard.type('mae', { delay: 40 })
    await expect(aside).toHaveCount(1)
    await expect(aside.locator('.suggestion-row-title')).toContainText('Mãe')
    await expect(aside.locator('.suggestion-row-aside')).toHaveText('marta')
    await expect(page.locator('.mention-autocomplete-item').first().locator('.suggestion-row-title')).toHaveText('marta')
    await aside.click()
    await expect(editor(page, TODAY).locator(`.inline-link[data-link-id="${MARTA}"]`)).toHaveText('Mãe')
    await settle(page)
    expect(file(ws)).toContain(`*** Hoje com [[id:${MARTA}][Mãe]]`)
  } finally {
    await ws.close()
  }
})

test('a link\'s label becomes one of its target\'s names from Edit label', async () => {
  const ws = await launchWith(org())
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await editor(page, CALLED).locator(`.inline-link[data-link-id="${MARTA}"]`).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Edit label' }).click()
    const field = page.locator('.link-label-editor input')
    await expect(field).toBeFocused()
    // Its label already differs from her name: the offer is there.
    const offer = page.locator('.link-label-editor-as-name')
    await expect(offer).toBeVisible()
    await field.fill('Sofi')
    await offer.click()
    await expect(page.locator('.link-label-editor')).toHaveCount(0)
    await page.waitForTimeout(1500)
    const text = file(ws)
    expect(text).toContain(`*** Liguei à [[id:${MARTA}][Sofi]]`)
    expect(text).toMatch(/:ALIASES: Sofi\n/)

    // A label that is her name, or one of her names, offers nothing.
    await editor(page, DINNER).locator(`.inline-link[data-link-id="${MARTA}"]`).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Edit label' }).click()
    await expect(field).toBeFocused()
    await expect(offer).toHaveCount(0)
    await field.fill('Sofi')
    await expect(offer).toHaveCount(0)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

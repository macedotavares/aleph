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

const CLARA = 'ac000000-0000-4000-a000-000000000001'
const DINNER = 'ac000000-0000-4000-a000-000000000002'
const CALLED = 'ac000000-0000-4000-a000-000000000003'
const TODAY = 'ac000000-0000-4000-a000-000000000004'

/** "clara" in the Library; on Home, a mention by her name, one labelled by hand, and a row to type in. */
const org = (claraDrawer = '') => `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Jantar com [[id:${CLARA}][clara]] hoje
${drawer(DINNER)}*** Liguei à [[id:${CLARA}][Clara]]
${drawer(CALLED)}*** Hoje
${drawer(TODAY)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** clara
${drawer(CLARA, claraDrawer)}`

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
    await editor(page, CLARA).click()
    await page.keyboard.press('End')
    for (const key of Array.from('clara', () => 'Backspace')) await page.keyboard.press(key)
    // Saves land while the name reads "Clara", the hand-made label's words.
    await page.keyboard.type('Clara', { delay: 40 })
    await page.waitForTimeout(700)
    await page.keyboard.type(' Nogueira', { delay: 40 })
    await settle(page)

    const text = file(ws)
    expect(text).toContain('*** Clara Nogueira\n')
    expect(text).toContain(`*** Jantar com [[id:${CLARA}][Clara Nogueira]] hoje`)
    expect(text).toContain(`*** Liguei à [[id:${CLARA}][Clara]]`)
  } finally {
    await ws.close()
  }
})

// docs/plans/clones-pills-links.md: undo used to relabel backwards, so the
// mention that followed her other name took the old main name, and the other
// name the rename took stayed gone.
test('undo of a rename typed to one of her other names puts back every label, and the name', async () => {
  const ws = await launchWith(org(':ALIASES: Clara\n'))
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await editor(page, CLARA).click()
    await page.keyboard.press('End')
    for (const key of Array.from('clara', () => 'Backspace')) await page.keyboard.press(key)
    await page.keyboard.type('Clara', { delay: 40 })
    await settle(page)
    expect(file(ws)).toContain(`*** Jantar com [[id:${CLARA}][Clara]] hoje`)
    expect(file(ws)).not.toContain(':ALIASES:')

    // Two steps: the typing, then the deleting. The first leaves her name
    // empty for a moment, and no label empties with it.
    await page.keyboard.press('ControlOrMeta+z')
    await settle(page)
    expect(file(ws)).not.toContain(`[[id:${CLARA}][]]`)
    await page.keyboard.press('ControlOrMeta+z')
    await settle(page)
    const text = file(ws)
    expect(text).toContain('*** clara\n')
    expect(text).toContain(':ALIASES: Clara\n')
    expect(text).toContain(`*** Jantar com [[id:${CLARA}][clara]] hoje`)
    expect(text).toContain(`*** Liguei à [[id:${CLARA}][Clara]]`)
  } finally {
    await ws.close()
  }
})

test('other names: set from the menu, shown as Also, and Make main keeps every mention', async () => {
  const ws = await launchWith(org())
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await editor(page, CLARA).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Other names…' }).click()
    const names = page.locator('.other-names-editor')
    await expect(names).toBeVisible()
    await expect(names.locator('.other-names-head')).toContainText('clara')
    await expect(page.getByLabel('Add another name')).toBeFocused()
    await page.keyboard.type('Clar')
    await page.keyboard.press('Enter')
    await expect(names.getByLabel('Other name', { exact: true })).toHaveValue('Clar')
    await page.keyboard.press('Escape')
    await expect(names).toHaveCount(0)
    await expect.poll(() => file(ws)).toContain(`:ID: ${CLARA}\n:CREATED: ${STAMP}\n:UPDATED: `)
    expect(file(ws)).toMatch(/:UPDATED: \[[^\]]+\]\n:ALIASES: Clar\n/)

    // Her page says so, under the title.
    await rowOf(page, CLARA).locator('.outline-item-bullet').first().dblclick()
    const also = page.locator('.hoist-title-also')
    await expect(also).toHaveText('AlsoClar')

    // Add her full name there, and make it the main one.
    await also.click()
    await expect(names).toBeVisible()
    await expect(page.getByLabel('Add another name')).toBeFocused()
    await page.keyboard.type('Clara Nogueira')
    await page.keyboard.press('Enter')
    const lines = names.getByLabel('Other name', { exact: true })
    await expect(lines).toHaveCount(2)
    await expect(lines.nth(1)).toHaveValue('Clara Nogueira')
    const full = names.locator('.other-names-row').nth(1)
    await full.hover()
    await full.locator('.other-names-make-main').click()
    await expect(page.locator('.hoist-title')).toHaveText('Clara Nogueira')
    await expect(names.locator('.other-names-head')).toContainText('Clara Nogueira')
    await page.keyboard.press('Escape')
    await expect(also).toHaveText('AlsoClar·clara')
    await page.waitForTimeout(1500)

    let text = file(ws)
    expect(text).toContain('*** Clara Nogueira\n')
    expect(text).toMatch(/:ALIASES: Clar clara\n/)
    // Every mention as it was written.
    expect(text).toContain(`*** Jantar com [[id:${CLARA}][clara]] hoje`)
    expect(text).toContain(`*** Liguei à [[id:${CLARA}][Clara]]`)

    // Undo puts the names back the way they were.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator('.hoist-title')).toHaveText('clara')
    await expect(also).toHaveText('AlsoClar·Clara Nogueira')
    await page.waitForTimeout(1500)
    text = file(ws)
    expect(text).toMatch(/\*\*\* clara\n[^*]*:ALIASES: Clar "Clara Nogueira"\n/)
  } finally {
    await ws.close()
  }
})

test('the @ menu lists her once where her own name matches, and finds her by another name and writes that name', async () => {
  const ws = await launchWith(org(':ALIASES: Clar Mãe\n'))
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await editor(page, TODAY).click()
    await page.keyboard.press('End')
    await page.keyboard.type(' com @cla', { delay: 40 })
    const aside = page.locator('.mention-autocomplete-item').filter({ has: page.locator('.suggestion-row-aside') })
    // "clara" and Clar both start with "cla": her own row alone (the answer of 2026-10-22).
    await expect(page.locator('.mention-autocomplete-item').first().locator('.suggestion-row-title')).toHaveText('clara')
    await expect(aside).toHaveCount(0)
    // A name only an other name holds offers its label, after her own row.
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
    await page.keyboard.type('mae', { delay: 40 })
    await expect(aside).toHaveCount(1)
    await expect(aside.locator('.suggestion-row-title')).toContainText('Mãe')
    await expect(aside.locator('.suggestion-row-aside')).toHaveText('clara')
    await expect(page.locator('.mention-autocomplete-item').first().locator('.suggestion-row-title')).toHaveText('clara')
    await aside.click()
    await expect(editor(page, TODAY).locator(`.inline-link[data-link-id="${CLARA}"]`)).toHaveText('Mãe')
    await settle(page)
    expect(file(ws)).toContain(`*** Hoje com [[id:${CLARA}][Mãe]]`)
  } finally {
    await ws.close()
  }
})

test('a link\'s label becomes one of its target\'s names from Edit label', async () => {
  const ws = await launchWith(org())
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await editor(page, CALLED).locator(`.inline-link[data-link-id="${CLARA}"]`).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Edit label' }).click()
    const field = page.locator('.link-label-editor input')
    await expect(field).toBeFocused()
    // Its label already differs from her name: the offer is there.
    const offer = page.locator('.link-label-editor-as-name')
    await expect(offer).toBeVisible()
    await field.fill('Clar')
    await offer.click()
    await expect(page.locator('.link-label-editor')).toHaveCount(0)
    await page.waitForTimeout(1500)
    const text = file(ws)
    expect(text).toContain(`*** Liguei à [[id:${CLARA}][Clar]]`)
    expect(text).toMatch(/:ALIASES: Clar\n/)

    // A label that is her name, or one of her names, offers nothing.
    await editor(page, DINNER).locator(`.inline-link[data-link-id="${CLARA}"]`).click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Edit label' }).click()
    await expect(field).toBeFocused()
    await expect(offer).toHaveCount(0)
    await field.fill('Clar')
    await expect(offer).toHaveCount(0)
    await page.keyboard.press('Escape')
  } finally {
    await ws.close()
  }
})

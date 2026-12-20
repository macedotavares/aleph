// What a bullet's disc says (2026-10-13): a folded row hides content.
// Fields are content, on a row and on a value whose node holds them, and a
// tag's empty fields are too (#1521, 2026-12-10): the row shows them, so its
// folded bullet says so. A value's node opens onto its own fields, and a
// node already up the chain opens none. A new tag starts with its Fields.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { rowWithText } from './rows.js'

const S = '[2026-10-13 Tue 09:00]'
const d = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${S}\n${extra}:END:\n`
const CORVEL = 'hh000000-0000-4000-a000-000000000001'
const TOMAS = 'hh000000-0000-4000-a000-000000000002'
const LONELY = 'hh000000-0000-4000-a000-000000000003'
const SECTOR = 'hh000000-0000-4000-a000-000000000010'
const EMPRESA = 'hh000000-0000-4000-a000-000000000011'
const CONTACTO = 'hh000000-0000-4000-a000-000000000012'
const ORG = `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Tomas  :pessoa:
${d(TOMAS, `:empresa: [[id:${CORVEL}][Corvel]]\n`)}*** Lonely  :empresa:
${d(LONELY)}*** Plain row
${d('hh000000-0000-4000-a000-000000000004')}** Library
${d('00000000-0000-0000-0000-000000000002')}*** Corvel  :empresa:
${d(CORVEL, `:sector: Tech\n:contacto: [[id:${TOMAS}][Tomas]]\n`)}** Tags
${d('00000000-0000-0000-0000-000000000004')}*** empresa
**** Fields
${d('hh000000-0000-4000-a000-000000000020', ':KIND: fields\n')}***** [[ref:${SECTOR}][sector]]
***** [[ref:${CONTACTO}][contacto]]
*** pessoa
**** Fields
${d('hh000000-0000-4000-a000-000000000021', ':KIND: fields\n')}***** [[ref:${EMPRESA}][empresa]]
** Properties
${d('00000000-0000-0000-0000-000000000005')}*** sector
${d(SECTOR, ':TYPE: free\n:MULTI: false\n')}*** empresa
${d(EMPRESA, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')}*** contacto
${d(CONTACTO, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n')}`

const disc = (page: Page, name: string) => rowWithText(page, name).locator('.outline-item-bullet').first()
const values = (page: Page) => page.locator('.property-field-values .outline-item-row')

test('fields give the disc, empty ones too, on a row and on a value', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Folded: Tomas holds a value, Lonely only empty fields, Plain row none.
    await expect(disc(page, 'Tomas')).toHaveAttribute('data-collapsed', '')
    await expect(disc(page, 'Lonely')).toHaveAttribute('data-collapsed', '')
    await expect(disc(page, 'Plain row')).not.toHaveAttribute('data-collapsed', '')
    // Lonely's bullet opens the tray of its empty fields, and the disc goes.
    await disc(page, 'Lonely').click()
    await expect(disc(page, 'Lonely')).not.toHaveAttribute('data-collapsed', '')
    await expect(page.locator('.property-tray')).toHaveCount(1)
    // Past the double-click window, which would open Lonely's page.
    await page.waitForTimeout(500)
    await disc(page, 'Lonely').click()
    await expect(page.locator('.property-tray')).toHaveCount(0)
    await expect(disc(page, 'Lonely')).toHaveAttribute('data-collapsed', '')

    // Tomas's value, Corvel, holds a sector: folded, it has the disc, and
    // it opens onto its own fields.
    await disc(page, 'Tomas').click()
    await expect(values(page)).toHaveCount(1)
    await expect(values(page).first().locator('.outline-item-bullet').first()).toHaveAttribute('data-collapsed', '')
    await values(page).first().locator('.outline-item-bullet').first().click()
    await expect(page.locator('.property-table')).toHaveCount(2)
    // Corvel's contacto names Tomas back: that Tomas opens no third table.
    const back = values(page).filter({ hasText: 'Tomas' }).first()
    await expect(back.locator('.outline-item-bullet').first()).not.toHaveAttribute('data-collapsed', '')
    await back.locator('.outline-item-bullet').first().click()
    await page.waitForTimeout(400)
    await expect(page.locator('.property-table')).toHaveCount(2)
  } finally {
    await ws.close()
  }
})

test('a tag typed as #tag starts with its Fields, in the file too', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await rowWithText(page, 'Plain row').locator('.block-editor-input').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' #brandnew', { delay: 30 })
    await page.keyboard.press('Enter')
    await gotoSection(page, 'Tags')
    await disc(page, 'brandnew').click()
    await expect(rowWithText(page, 'Fields')).toBeVisible()
    await expect
      .poll(() => workspaceText(ws.dir))
      .toMatch(/^(\*+) brandnew\n(?:.*\n)*?\1\* Fields\n:PROPERTIES:\n(?:.*\n)*?:KIND: fields\n/m)
  } finally {
    await ws.close()
  }
})

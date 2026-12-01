// What a bullet's disc says (2026-10-13): a folded row hides content.
// Filled fields are content, on a row and on a value whose node holds them;
// a tag's empty fields are not, though the bullet still opens their tray. A
// value's node opens onto its own fields, and a node already up the chain
// opens none. A new tag starts with its Fields.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const S = '[2026-10-13 Tue 09:00]'
const d = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${S}\n${extra}:END:\n`
const NORTHLY = 'hh000000-0000-4000-a000-000000000001'
const RISHI = 'hh000000-0000-4000-a000-000000000002'
const LONELY = 'hh000000-0000-4000-a000-000000000003'
const SECTOR = 'hh000000-0000-4000-a000-000000000010'
const EMPRESA = 'hh000000-0000-4000-a000-000000000011'
const CONTACTO = 'hh000000-0000-4000-a000-000000000012'
const ORG = `* Root
${d('00000000-0000-0000-0000-000000000001')}** Home
${d('00000000-0000-0000-0000-000000000008')}*** Rishi  :pessoa:
${d(RISHI, `:empresa: [[id:${NORTHLY}][Northly]]\n`)}*** Lonely  :empresa:
${d(LONELY)}*** Plain row
${d('hh000000-0000-4000-a000-000000000004')}** Library
${d('00000000-0000-0000-0000-000000000002')}*** Northly  :empresa:
${d(NORTHLY, `:sector: Tech\n:contacto: [[id:${RISHI}][Rishi]]\n`)}** Tags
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


const row = (page: Page, name: string) =>
  page.locator('.outline-item-row', { has: page.locator('.block-editor-input, .clone-pill', { hasText: new RegExp(`^${name}$`) }) }).first()
const disc = (page: Page, name: string) => row(page, name).locator('.outline-item-bullet').first()
const values = (page: Page) => page.locator('.property-field-values .outline-item-row')

test('filled fields give the disc, on a row and on a value; empty ones open their tray without it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Folded: Rishi holds a value, Lonely only empty fields.
    await expect(disc(page, 'Rishi')).toHaveAttribute('data-collapsed', '')
    await expect(disc(page, 'Lonely')).not.toHaveAttribute('data-collapsed', '')
    // Lonely's bullet still opens the tray of its empty fields.
    await disc(page, 'Lonely').click()
    await expect(page.locator('.property-tray')).toHaveCount(1)
    // Past the double-click window, which would open Lonely's page.
    await page.waitForTimeout(500)
    await disc(page, 'Lonely').click()
    await expect(page.locator('.property-tray')).toHaveCount(0)

    // Rishi's value, Northly, holds a sector: folded, it has the disc, and
    // it opens onto its own fields.
    await disc(page, 'Rishi').click()
    await expect(values(page)).toHaveCount(1)
    await expect(values(page).first().locator('.outline-item-bullet').first()).toHaveAttribute('data-collapsed', '')
    await values(page).first().locator('.outline-item-bullet').first().click()
    await expect(page.locator('.property-table')).toHaveCount(2)
    // Northly's contacto names Rishi back: that Rishi opens no third table.
    const back = values(page).filter({ hasText: 'Rishi' }).first()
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
    await row(page, 'Plain row').locator('.block-editor-input').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' #brandnew', { delay: 30 })
    await page.keyboard.press('Enter')
    await gotoSection(page, 'Tags')
    await disc(page, 'brandnew').click()
    await expect(row(page, 'Fields')).toBeVisible()
    await expect
      .poll(() => workspaceText(ws.dir))
      .toMatch(/^(\*+) brandnew\n(?:.*\n)*?\1\* Fields\n:PROPERTIES:\n(?:.*\n)*?:KIND: fields\n/m)
  } finally {
    await ws.close()
  }
})

// The formulas' sales fixture and the locators their specs share
// (formula-fields.spec.ts, formula-field-chips.spec.ts): #invoice binding
// Total, Price and Quantity, Total set by You until a test sets it, and two
// invoices; a property's settings, the formula picker's rows, the editor's
// text.

import { expect } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, workspaceText } from './workspace.js'
import { heading } from '../test-support/org-headings.js'

export const id = (n: number) => `f4e00000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

/** The workspace's text without the drawers' own lines. */
export const file = (dir: string) =>
  workspaceText(dir)
    .split('\n')
    .filter((l) => !/^:(ID|CREATED|UPDATED|PROPERTIES|END):/.test(l))
    .join('\n')

export const settingRow = (page: Page, label: string) =>
  page
    .locator('.settings-row')
    .filter({ has: page.locator('.settings-row-label', { hasText: new RegExp(`^${label}$`) }) })
    .first()

export const focusedText = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement).textContent)
/** The editor's text without the zero-width space it keeps after a pill. */
export const typedText = async (page: Page) => (await focusedText(page)).replace(/\u200B/gu, '')
export const options = (page: Page) => page.locator('.formula-picker [role="option"]')
/** The picker's row whose title is `title`. */
export const option = (page: Page, title: string) =>
  options(page).filter({ has: page.locator('.suggestion-row-title', { hasText: new RegExp(`^${title}\u200B?$`) }) })

/** A definition's settings, opened from the Properties page; a definition left open there stays open. */
export async function openDefinition(page: Page, name: string): Promise<void> {
  await gotoSection(page, 'Properties')
  await page.waitForTimeout(300)
  if ((await page.locator('.app-main .settings-rows:not(.settings-rows--tag)').count()) > 0) return
  await page
    .locator('.app-main .outline-item-row')
    .filter({ has: page.locator('.block-editor-input', { hasText: new RegExp(`^${name}$`) }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .click()
  await expect(settingRow(page, 'Type')).toBeVisible()
}

export async function pickSetBy(page: Page, choice: string): Promise<void> {
  await settingRow(page, 'Set by').locator('.settings-row-value').click()
  await page.locator('.settings-popover .settings-popover-item', { hasText: new RegExp(`^${choice}$`) }).click()
}

// The shape of backlog #1556: #invoice binding Total, Price and Quantity,
// Total set by You until a test sets it, and two invoices.
export const SALE_TAG = id(50)
export const SALE_TOTAL = id(51)
export const SALE_PRICE = id(52)
export const SALE_QTY = id(53)
export const SALE_A = id(54)
export const SALE_B = id(55)
export const SALES =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(3, 'Invoice A  :invoice:', SALE_A, ':price: 10\n:quantity: 2\n') +
  heading(3, 'Invoice B  :invoice:', SALE_B, ':price: 12\n:quantity: 3\n') +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'invoice', SALE_TAG) +
  heading(4, 'Fields', id(56), ':KIND: fields\n') +
  `***** [[ref:${SALE_TOTAL}][total]]\n***** [[ref:${SALE_PRICE}][price]]\n***** [[ref:${SALE_QTY}][quantity]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'total', SALE_TOTAL, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'price', SALE_PRICE, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'quantity', SALE_QTY, ':TYPE: number\n:MULTI: false\n')
/** A property's value worked out by its formula on one node open on Home. */
export const computedOn = (page: Page, nodeId: string, defId: string) =>
  page
    .locator(
      `.app-main .outline-item:has(> .outline-item-row[data-row-block-id="${nodeId}"]) .property-field-computed[data-field-property-id="${defId}"] .property-field-computed-value`,
    )
    .first()
export const SALE_FORMULA = `=[@[[id:${SALE_PRICE}][price]]]*[@[[id:${SALE_QTY}][quantity]]]\n:KIND: formula\n`

/** A node on Home open, its Properties showing. */
export async function openOnHome(page: Page, nodeId: string): Promise<void> {
  await gotoSection(page, 'Notebook')
  const row = page.locator(`.app-main .outline-item-row[data-row-block-id="${nodeId}"]`).first()
  await row.locator('.outline-item-bullet').first().click()
  await expect(page.locator(`.app-main .property-field-values[data-field-block-id="${nodeId}"]`).first()).toBeVisible()
}

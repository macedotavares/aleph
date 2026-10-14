// Text settings (E2, docs/plans/text-settings.md): Settings › Appearance
// sets the face of what you write, the text size and the page's width,
// each a step, applied at once and kept on this machine.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A row to read
${drawer('e2000000-0000-4000-a000-000000000001')}**** [[id:e2000000-0000-4000-a000-000000000002][Lara]]
*** Lara
${drawer('e2000000-0000-4000-a000-000000000002')}`

const row = (page: Page) => page.locator('.block-editor-input', { hasText: /^A row to read$/ }).first()
const style = (page: Page, sel: string, prop: string) =>
  page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop)

async function choose(page: Page, label: string, option: string) {
  await page
    .locator('.settings-field', { has: page.locator('.settings-field-label', { hasText: new RegExp(`^${label}$`) }) })
    .getByRole('radio', { name: option, exact: true })
    .click()
}

test('the face, the text size and the page width change at once, and stay', async () => {
  const ws = await launchWith(SOURCE)
  try {
    let page = ws.page
    await gotoSection(page, 'Home')
    await expect(row(page)).toBeVisible()
    expect(await style(page, '.app-main-inner', 'max-width')).toBe('720px')
    expect(await style(page, '.block-editor-input', 'font-size')).toBe('15px')

    await page.keyboard.press('Meta+,')
    await choose(page, 'Font', 'Serif')
    await choose(page, 'Text size', 'Large')
    await choose(page, 'Page width', 'Wide')
    await page.keyboard.press('Escape')

    expect(await style(page, '.block-editor-input', 'font-family')).toMatch(/ui-serif/)
    // A row resting as a pill, here Lara placed twice, is a row too.
    expect(await style(page, '.pill-widget .clone-pill', 'font-family')).toMatch(/ui-serif/)
    expect(await style(page, '.block-editor-input', 'font-size')).toBe('17px')
    expect(await style(page, '.app-main-inner', 'max-width')).toBe('960px')
    // The chrome keeps the UI's face.
    expect(await style(page, '.sidebar-item-label', 'font-family')).not.toMatch(/ui-serif/)

    page = await ws.relaunch()
    await gotoSection(page, 'Home')
    await expect(row(page)).toBeVisible()
    expect(await style(page, '.block-editor-input', 'font-family')).toMatch(/ui-serif/)
    expect(await style(page, '.app-main-inner', 'max-width')).toBe('960px')
  } finally {
    await ws.close()
  }
})

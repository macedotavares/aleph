// Text settings (E2, docs/plans/text-settings.md): Settings › Appearance
// sets the text size and the page's width, each a step, applied at once
// and kept on this machine. The face went on 2026-11-23 (design-system
// D141): rows are Geist, titles Source Serif (serif-titles.spec.ts).

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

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
    .locator('.settings-item', { has: page.locator('.settings-item-label', { hasText: new RegExp(`^${label}$`) }) })
    .getByRole('radio', { name: option, exact: true })
    .click()
}

test('the text size and the page width change at once, and stay', async () => {
  const ws = await launchWith(SOURCE)
  try {
    let page = ws.page
    await gotoSection(page, 'Notebook')
    await expect(row(page)).toBeVisible()
    expect(await style(page, '.app-main-inner', 'max-width')).toBe('720px')
    expect(await style(page, '.block-editor-input', 'font-size')).toBe('15px')

    await page.keyboard.press('ControlOrMeta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Appearance' }).click()
    await choose(page, 'Text size', 'Large')
    await choose(page, 'Page width', 'Wide')
    await page.keyboard.press('Escape')

    expect(await style(page, '.block-editor-input', 'font-size')).toBe('17px')
    // A row resting as a pill, here Lara placed twice, is a row too.
    expect(await style(page, '.pill-widget .clone-pill', 'font-size')).toBe('17px')
    expect(await style(page, '.app-main-inner', 'max-width')).toBe('960px')

    page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await expect(row(page)).toBeVisible()
    expect(await style(page, '.block-editor-input', 'font-size')).toBe('17px')
    expect(await style(page, '.app-main-inner', 'max-width')).toBe('960px')
  } finally {
    await ws.close()
  }
})

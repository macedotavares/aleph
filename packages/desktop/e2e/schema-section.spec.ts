// The Schema section (2026-10-05, overruling the Schema plan's D2 and D3):
// the title and the Tags | Properties switcher share a line, the switcher
// aligned right, at the section's top level only. A tag's or a property's
// page has no switcher, and its breadcrumbs start Schema › Tags or
// Schema › Properties; the Schema crumb opens the section.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, IDS, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const crumbs = (page: Page) => page.locator('.breadcrumb-bar .breadcrumb-crumb')

async function hoist(page: Page, rowText: RegExp) {
  await page
    .locator('.outline-item-row', { has: page.locator('.block-editor-input, .pill-widget', { hasText: rowText }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .dblclick()
}

test('the switcher sits on the title line, aligned right', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Schema')
    const title = (await page.locator('.schema-header .section-title').boundingBox())!
    const switcher = (await page.locator('.schema-header .schema-switcher').boundingBox())!
    const header = (await page.locator('.schema-header').boundingBox())!
    expect(Math.abs((title.y + title.height / 2) - (switcher.y + switcher.height / 2))).toBeLessThan(4)
    expect(Math.abs((switcher.x + switcher.width) - (header.x + header.width))).toBeLessThan(2)
    expect(switcher.x).toBeGreaterThan(title.x + title.width)
    // At the top level the bar shows no crumbs.
    await expect(crumbs(page)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("a tag's page has no switcher, and its crumbs start Schema › Tags", async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Tags')
    await hoist(page, /^task$/)
    await expect(page.locator('.hoist-title')).toHaveText('task')
    await expect(page.locator('.schema-switcher')).toHaveCount(0)
    await expect(crumbs(page)).toHaveText(['Schema', 'Tags'])

    // The Schema crumb opens the section, on Tags.
    await crumbs(page).first().click()
    await expect(page.locator('.schema-header .section-title')).toHaveText('Schema')
    await expect(page.locator('.schema-switcher .segmented-option--selected')).toHaveText('Tags')
  } finally {
    await ws.close()
  }
})

test("a property's page has no switcher, and its crumbs start Schema › Properties", async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Properties')
    await page.locator(`.outline-item-row[data-row-block-id="${IDS.STATUS}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(page.locator('.schema-switcher')).toHaveCount(0)
    await expect(crumbs(page)).toHaveText(['Schema', 'Properties'])
  } finally {
    await ws.close()
  }
})

test("the row's menu has no placeholders", async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Library')
    await page.locator('.block-editor-input', { hasText: 'Write the thing' }).first().click({ button: 'right' })
    const menu = page.locator('.block-context-menu')
    await expect(menu).toBeVisible()
    await expect(menu.locator('.block-context-menu-item', { hasText: /^Complete$/ })).toHaveCount(0)
    await expect(menu.locator('.block-context-menu-item', { hasText: /^Duplicate$/ })).toHaveCount(0)
    await expect(menu.locator('.block-context-menu-item:disabled')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

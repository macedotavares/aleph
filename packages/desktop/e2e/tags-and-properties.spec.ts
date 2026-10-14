// Tags and Properties, each a section of its own (2026-10-14): a title with
// no View button, at the sidebar's bottom with the Library and the Trash. A
// tag's or a property's page starts its crumbs at its section's icon, which
// opens the section's top level.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, IDS, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const crumbs = (page: Page) => page.locator('.breadcrumb-bar .crumb')

async function hoist(page: Page, rowText: RegExp) {
  await page
    .locator('.outline-item-row', { has: page.locator('.block-editor-input, .pill-widget', { hasText: rowText }) })
    .first()
    .locator('.outline-item-bullet')
    .first()
    .dblclick()
}

test('each section has its title and no View button', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    for (const section of ['Tags', 'Properties']) {
      await gotoSection(page, section)
      await expect(page.locator('.section-title')).toHaveText(section)
      await expect(page.locator('.sidebar-item--active')).toHaveText(section)
      await expect(page.locator('.page-view-button')).toHaveCount(0)
      // At the top level the bar shows no crumbs.
      await expect(crumbs(page)).toHaveCount(0)
    }
    await expect(page.getByText(/schema/i)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("a tag's crumbs start at Tags, which opens the section", async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Tags')
    await hoist(page, /^task$/)
    await expect(page.locator('.hoist-title')).toHaveText('task')
    await expect(crumbs(page)).toHaveText(['Tags'])
    await expect(crumbs(page).first()).toHaveClass(/crumb--icon/)

    await crumbs(page).first().click()
    await expect(page.locator('.section-title')).toHaveText('Tags')
    await expect(page.locator('.hoist-title')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("a property's crumbs start at Properties", async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    await gotoSection(page, 'Properties')
    await page.locator(`.outline-item-row[data-row-block-id="${IDS.STATUS}"] .outline-item-bullet`).first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveCount(1)
    await expect(crumbs(page)).toHaveText(['Properties'])
    await expect(page.locator('.sidebar-item--active')).toHaveText('Properties')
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

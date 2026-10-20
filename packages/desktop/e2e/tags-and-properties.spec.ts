// Tags and Properties, each a section of its own (2026-10-14): a title with
// a View button (since 2026-10-20; a tag's and a property's own page keep the
// schema's order, e2e/views.spec.ts), at the sidebar's bottom with the
// Library and the Trash. A tag's or a property's page starts its crumbs at
// its section's icon, which opens the section's top level.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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

test('each section has its title and a View button', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  try {
    for (const section of ['Tags', 'Properties']) {
      await gotoSection(page, section)
      await expect(page.locator('.section-title')).toHaveText(section)
      await expect(page.locator('.sidebar-item--active')).toHaveText(section)
      await expect(page.locator('.section-title-wrapper .page-view-button')).toHaveCount(1)
      // At the top level the bar shows no crumbs.
      await expect(crumbs(page)).toHaveCount(0)
    }
    await expect(page.getByText(/schema/i)).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// Your answer of 2026-10-19: the two sections take a view, as Home and the
// Library do. It changes what shows; the file keeps the tags in their order,
// which picks a new tag's colour.
const STAMP = '[2026-01-05 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SECTIONS = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Pear  :zebra:apple:
${drawer('d1000000-0000-4000-a000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** zebra
${drawer('d1000000-0000-4000-a000-000000000002')}*** apple
${drawer('d1000000-0000-4000-a000-000000000003')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
:PROPERTIES:
:ID: ${IDS.STATUS}
:CREATED: ${STAMP}
:TYPE: text
:MULTI: false
:END:
*** notes
:PROPERTIES:
:ID: ${IDS.NOTES}
:CREATED: ${STAMP}
:TYPE: boolean
:MULTI: false
:END:
`

const topRows = (page: Page) =>
  page.locator('.outliner > .outline-item > .outline-item-row .block-editor-input').allTextContents()

test('a sort on Tags and on Properties orders the section and lands on its drawer, the file keeping its order', async () => {
  const ws = await launchWith(SECTIONS)
  const { page } = ws
  const org = () => readFileSync(join(ws.dir, 'workspace.org'), 'utf8')
  try {
    await gotoSection(page, 'Tags')
    await expect.poll(() => topRows(page)).toEqual(['zebra', 'apple'])
    await page.locator('.section-title-wrapper .page-view-button').click()
    await page.locator('.view-panel').getByLabel('Sort by').selectOption({ label: 'Text' })
    await expect.poll(() => topRows(page)).toEqual(['apple', 'zebra'])
    await expect.poll(org).toMatch(/\*\* Tags\n:PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000004\n[^]*?:SORT: text\n:END:/)
    expect(org()).toMatch(/\*\*\* zebra\n[^]*\*\*\* apple\n/)
    await page.keyboard.press('Escape')

    await gotoSection(page, 'Properties')
    await expect.poll(() => topRows(page)).toEqual(['status', 'notes'])
    await page.locator('.section-title-wrapper .page-view-button').click()
    await page.locator('.view-panel').getByLabel('Sort by').selectOption({ label: 'Text' })
    await expect.poll(() => topRows(page)).toEqual(['notes', 'status'])
    await expect.poll(org).toMatch(/\*\* Properties\n:PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000005\n[^]*?:SORT: text\n:END:/)
    expect(org()).toMatch(/\*\*\* status\n[^]*\*\*\* notes\n/)

    // A tag's own page keeps the schema's order: no View button there.
    await page.keyboard.press('Escape')
    await gotoSection(page, 'Tags')
    await hoist(page, /^zebra$/)
    await expect(page.locator('.hoist-title')).toHaveText('zebra')
    await expect(page.locator('.page-view-button')).toHaveCount(0)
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

// Cmd and Shift open a node elsewhere (W1, W3, docs/plans/tabs-and-windows.md):
// Cmd+click a new tab, Shift+click the side pane, on every pill: a link in a
// row's text, a row resting as its one link, a clone's pill. A bullet's
// double click with the same keys opens its row the same way, and the page
// stays where it was, the row folded or open as it was left. A result in
// Cmd+F opens the same ways, by its keys or a click, and the bottom of the
// panel lists the keys (the answer, 2026-11-18).

import { centreBelow, inkIn, textInk } from './ink.js'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-14 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PROJECT = 'oe000000-0000-4000-a000-000000000001'
const MEETING = 'oe000000-0000-4000-a000-000000000002'
// Meeting is placed twice in Home, under Project too, so its row rests as a
// clone's pill.
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project
${drawer(PROJECT)}**** A step
${drawer('oe000000-0000-4000-a000-000000000003')}**** [[id:${MEETING}][Meeting]]
*** Notes on [[id:${PROJECT}][Project]] today
${drawer('oe000000-0000-4000-a000-000000000004')}*** [[id:${PROJECT}][Project]]
${drawer('oe000000-0000-4000-a000-000000000005')}*** Meeting
${drawer(MEETING)}`

const linkInText = (page: Page) =>
  page.locator('.block-editor-input', { hasText: 'Notes on' }).locator(`.inline-link[data-link-id="${PROJECT}"]`)
const pillRow = (page: Page) => page.locator('.outline-item-row.is-virtual-pill .inline-link').first()
const clonePill = (page: Page) => page.locator('.pill-widget .clone-pill', { hasText: /^Meeting$/ }).first()
const projectBullet = (page: Page) =>
  page.locator(`.app-main:not(.app-main--side) .outline-item-row[data-row-block-id="${PROJECT}"]`).first().locator('.outline-item-bullet')
const tabs = (page: Page) => page.locator('.titlebar-tab .titlebar-tab-title')
const activeTab = (page: Page) => page.locator('.titlebar-tab.is-active .titlebar-tab-title')
// The page in the side pane names itself under the bar (2026-11-17).
const sideTitle = (page: Page) => page.locator('.side-pane .hoist-title').last()
const folded = (page: Page) => projectBullet(page).getAttribute('data-collapsed')

async function backHome(page: Page) {
  await page.locator('.titlebar-tab', { hasText: 'Notebook' }).locator('.titlebar-tab-title').click()
  await expect(activeTab(page)).toHaveText('Notebook')
}

test('Cmd opens a new tab from a link, a pill row, a clone pill and a bullet’s double click', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(clonePill(page)).toBeVisible()
    const was = await folded(page)

    await linkInText(page).click({ modifiers: ['ControlOrMeta'] })
    await expect(tabs(page)).toHaveText(['Notebook', 'Project'])
    await expect(activeTab(page)).toHaveText('Project')
    await backHome(page)

    await pillRow(page).click({ modifiers: ['ControlOrMeta'] })
    await expect(tabs(page)).toHaveCount(3)
    await expect(activeTab(page)).toHaveText('Project')
    await backHome(page)

    await clonePill(page).click({ modifiers: ['ControlOrMeta'] })
    await expect(tabs(page)).toHaveCount(4)
    await expect(activeTab(page)).toHaveText('Meeting')
    await backHome(page)
    // The press opened the pill's node and selected no row.
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(0)

    await projectBullet(page).dblclick({ modifiers: ['ControlOrMeta'] })
    await expect(tabs(page)).toHaveCount(5)
    await expect(activeTab(page)).toHaveText('Project')
    await backHome(page)
    // The double click's first press folded and opened nothing.
    expect(await folded(page)).toBe(was)
  } finally {
    await ws.close()
  }
})

test('Shift opens the side pane from a link, a pill row, a clone pill and a bullet’s double click', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(clonePill(page)).toBeVisible()
    const was = await folded(page)

    await clonePill(page).click({ modifiers: ['Shift'] })
    await expect(sideTitle(page)).toHaveText('Meeting')
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(0)

    await linkInText(page).click({ modifiers: ['Shift'] })
    await expect(sideTitle(page)).toHaveText('Project')

    await page.locator('.side-pane').getByLabel('Close the side pane').click()
    await expect(page.locator('.side-pane')).toHaveCount(0)
    await pillRow(page).click({ modifiers: ['Shift'] })
    await expect(sideTitle(page)).toHaveText('Project')

    await page.locator('.side-pane').getByLabel('Close the side pane').click()
    await projectBullet(page).dblclick({ modifiers: ['Shift'] })
    await expect(sideTitle(page)).toHaveText('Project')
    // The page stayed on Home, the row folded or open as it was.
    await expect(page.locator('.app-main:not(.app-main--side) .hoist-title')).toHaveCount(0)
    await page.waitForTimeout(400)
    expect(await folded(page)).toBe(was)
  } finally {
    await ws.close()
  }
})

// Inside the side pane, Shift means the other pane: the main view (your
// answer, 2026-11-18). The pane's menu offers Open in main view with ⇧, and
// Cmd keeps opening a new tab.
test('Shift inside the side pane opens the node in the main view, and the pane’s menu offers it with ⇧', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const mainTitle = () => page.locator('.app-main:not(.app-main--side) .hoist-title').last()
    await linkInText(page).click({ modifiers: ['Shift'] })
    await expect(sideTitle(page)).toHaveText('Project')

    // Project's own row of Meeting, a clone's pill in the pane.
    await page.locator('.side-pane .pill-widget .clone-pill', { hasText: /^Meeting$/ }).first().click({ modifiers: ['Shift'] })
    await expect(mainTitle()).toHaveText('Meeting')
    await expect(sideTitle(page)).toHaveText('Project')

    // The pane's title: Open in main view, with its key.
    await sideTitle(page).click({ button: 'right' })
    const item = page.locator('.block-context-menu-item', { hasText: 'Open in main view' })
    await expect(item).toBeVisible()
    await expect(item.locator('.block-context-menu-shortcut')).toHaveText('⇧')
    // The key's ink centred on the label's capitals (the rule of 2026-10-28).
    await page.waitForTimeout(300)
    const box = present(await item.locator('.block-context-menu-shortcut').boundingBox())
    // A muted key, fainter than the label's ink.
    const shift = present(await inkIn(page, { x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4 }, 25))
    const capital = await textInk(page, item.locator('.block-context-menu-label'), 'O')
    expect(Math.abs(centreBelow(shift, capital))).toBeLessThanOrEqual(0.75)
    await item.click()
    await expect(mainTitle()).toHaveText('Project')
    await expect(sideTitle(page)).toHaveText('Project')

    // The main view's own menu offers none.
    await mainTitle().click({ button: 'right' })
    await expect(page.locator('.block-context-menu-item', { hasText: 'Open to the side' })).toBeVisible()
    await expect(page.locator('.block-context-menu-item', { hasText: 'Open in main view' })).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// Pinned's and Recent's entries open elsewhere the same way, and from their
// menu (the Inbox, 2026-10-28); Unpin stays Pinned's own.
const PINNED = `${SOURCE}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${PROJECT}][Project]]
`
const sidebarEntry = (page: Page, list: string, name: string) =>
  page
    .locator('.sidebar-section', { has: page.locator('.sidebar-section-title', { hasText: list }) })
    .locator('.sidebar-row-name', { hasText: new RegExp(`^${name}$`) })

test('Pinned\'s and Recent\'s entries open in a new tab with Cmd, the side pane with Shift, and from their menu', async () => {
  const ws = await launchWith(PINNED)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    // Meeting opened once, from Cmd+F, so Recent lists it; then back to Home.
    await page.keyboard.press('ControlOrMeta+f')
    await page.locator('.global-search-input').fill('Meeting')
    await page.locator('.global-search-item', { hasText: 'Meeting' }).first().click()
    await expect(page.locator('.hoist-title')).toHaveText(['Meeting'])
    await gotoSection(page, 'Notebook')
    await expect(page.locator('.hoist-title')).toHaveCount(0)

    await sidebarEntry(page, 'Pinned', 'Project').click({ modifiers: ['ControlOrMeta'] })
    await expect(tabs(page)).toHaveText(['Notebook', 'Project'])
    await expect(activeTab(page)).toHaveText('Project')
    await backHome(page)

    await sidebarEntry(page, 'Recent', 'Meeting').click({ modifiers: ['Shift'] })
    await expect(sideTitle(page)).toHaveText('Meeting')
    // The page stayed on Home.
    await expect(page.locator('.app-main:not(.app-main--side) .hoist-title')).toHaveCount(0)
    await page.locator('.side-pane').getByLabel('Close the side pane').click()

    await sidebarEntry(page, 'Pinned', 'Project').click({ button: 'right' })
    const menu = page.locator('.block-context-menu')
    // The node's own menu (R4): these among its entries.
    await expect(menu.locator('.block-context-menu-label')).toContainText(['Open in new tab', 'Open to the side', 'Unpin from sidebar'])
    await menu.getByText('Open to the side').click()
    await expect(sideTitle(page)).toHaveText('Project')
    await page.locator('.side-pane').getByLabel('Close the side pane').click()

    await sidebarEntry(page, 'Recent', 'Meeting').click({ button: 'right' })
    await expect(menu.locator('.block-context-menu-label')).toContainText(['Open in new tab', 'Open to the side', 'Pin to sidebar'])
    await menu.getByText('Open in new tab').click()
    // A new tab opens beside the one in view.
    await expect(tabs(page)).toHaveText(['Notebook', 'Meeting', 'Project'])
    await expect(activeTab(page)).toHaveText('Meeting')
  } finally {
    await ws.close()
  }
})

test('a result in Cmd+F opens to the side with Shift, in a new tab with Cmd, and the panel lists the keys', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const results = page.locator('.global-search-item')
    const hints = page.locator('.global-search-footer > span')
    async function search(query: string) {
      await page.keyboard.press('ControlOrMeta+f')
      await page.locator('.global-search-input').fill(query)
      await expect(results.first().locator('.suggestion-row-title')).toHaveText(query)
    }
    const closed = () => expect(page.locator('.global-search-modal')).toHaveCount(0)

    // Opened from no row, there is no link to insert.
    await search('Meeting')
    await expect(hints).toHaveText(['↩ Open', '⇧↩ Open to the side', '⇧⌘↩ Open in new tab'])
    await page.keyboard.press('Shift+Enter')
    await closed()
    await expect(sideTitle(page)).toHaveText('Meeting')
    // One tab draws no strip.
    await expect(tabs(page)).toHaveCount(0)
    await expect(page.locator('.app-main:not(.app-main--side) .section-title')).toHaveText('Notebook')

    // A Shift+click walks the open pane to the result.
    await search('Project')
    await results.first().click({ modifiers: ['Shift'] })
    await closed()
    await expect(sideTitle(page)).toHaveText('Project')
    await expect(tabs(page)).toHaveCount(0)

    await search('Meeting')
    await page.keyboard.press('ControlOrMeta+Shift+Enter')
    await closed()
    await expect(tabs(page)).toHaveText(['Notebook', 'Meeting'])
    await expect(activeTab(page)).toHaveText('Meeting')
    await backHome(page)

    await search('Project')
    await results.first().click({ modifiers: ['ControlOrMeta'] })
    await closed()
    await expect(tabs(page)).toHaveCount(3)
    await expect(activeTab(page)).toHaveText('Project')
    await backHome(page)

    // Opened from a row being edited, Cmd+Enter's link joins the list.
    await page.locator('.block-editor-input', { hasText: 'Notes on' }).first().click({ position: { x: 4, y: 4 } })
    await expect(page.locator('.block-editor-input:focus')).toContainText('Notes on')
    await search('Project')
    await expect(hints).toHaveText(['↩ Open', '⇧↩ Open to the side', '⇧⌘↩ Open in new tab', '⌘↩ Insert a link'])
    await page.keyboard.press('Escape')
    await closed()
  } finally {
    await ws.close()
  }
})

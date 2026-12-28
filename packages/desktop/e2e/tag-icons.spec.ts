// The icon a tag gives its nodes (docs/plans/tag-icons.md, backlog #2157):
// picked in the tag's settings, kept as `:ICON:` in the tag's drawer, drawn
// before the name of every node with the tag and no icon of its own (its
// rows, its page's title, a link to it, a crumb, a tab), and gone with the
// tag's own. A node's own icon wins. Each pick is one undo step.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'

const DUNES = 'ic100000-0000-4000-a000-000000000001'
const CHAPTER = 'ic100000-0000-4000-a000-000000000002'
const RIVER = 'ic100000-0000-4000-a000-000000000003'
const ASK = 'ic100000-0000-4000-a000-000000000004'
const PLAIN = 'ic100000-0000-4000-a000-000000000005'
const BOOK = 'ic100000-0000-4000-a000-000000000006'
const NOVEL = 'ic100000-0000-4000-a000-000000000007'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** The dunes  :novel:
${drawer(DUNES)}**** First chapter
${drawer(CHAPTER)}*** The river  :book:
${drawer(RIVER, ':ICON: 🧭\n')}*** Ask for [[id:${DUNES}][The dunes]] at the library
${drawer(ASK)}*** Loose note
${drawer(PLAIN)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** book
${drawer(BOOK, ':COLOR: teal\n')}*** novel
${drawer(NOVEL, ':COLOR: red\n:EXTENDS: book\n')}`

const main = (page: Page): Locator => page.locator('.app-main:not(.app-main--side)')
const icon = (page: Page, id: string): Locator => main(page).locator(`.outline-item-row[data-row-block-id="${id}"]`).first().locator('.node-icon--row')
const setting = (page: Page): Locator => main(page).locator('.settings-rows--tag .settings-row', { hasText: /^Icon/ }).locator('.settings-row-value')

const drawerOf = (ws: Workspace, blockId: string): string => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${blockId}`)
  return at === -1 ? '' : text.slice(at, text.indexOf(':END:', at))
}

/** What a link to `id` draws before its label (`lib/link-icons.ts`). */
const linkIcon = (page: Page, id: string) =>
  page.evaluate((target) => {
    const link = document.querySelector(`.inline-link[data-link-id="${target}"]`)
    return link === null ? null : getComputedStyle(link, '::before').content
  }, id)

async function openRow(page: Page, id: string, title: string): Promise<void> {
  await rowOf(page, id).locator('.outline-item-bullet').first().dblclick()
  await expect(main(page).locator('.hoist-title')).toHaveText([title])
}

/** The Notebook's own list: its item returns to the page last seen under it. */
async function notebook(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  if ((await main(page).locator('.hoist-title').count()) > 0) await main(page).locator('.breadcrumb-bar .crumb').first().click()
  await expect(main(page).locator('.hoist-title')).toHaveCount(0)
}

test('an icon picked for a tag draws on every node with it that has none, wherever the name shows, and leaves with Remove', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Tags')
    await openRow(page, BOOK, 'book')
    await expect(setting(page)).toHaveText('None')
    await setting(page).click()
    await expect(page.locator('.emoji-panel.is-drawn')).toBeVisible()
    await expect(page.locator('.emoji-panel-remove')).toHaveCount(0)
    await page.keyboard.type('books')
    await expect(page.locator('.emoji-panel [role="row"] [frimousse-emoji]').first()).toHaveText('📚')
    await page.keyboard.press('Enter')
    await expect(setting(page)).toHaveText('📚')
    await expect.poll(() => drawerOf(ws, BOOK)).toContain(':ICON: 📚')
    // The tag shows none at its own title.
    await expect(main(page).locator('.node-icon--title')).toHaveCount(0)
    await page.screenshot({ path: `${process.env['SHOTS'] ?? 'test-results'}/tag-icon-setting.png` })

    // The tag that extends it takes it, and says so.
    await gotoSection(page, 'Tags')
    await openRow(page, NOVEL, 'novel')
    await expect(setting(page)).toHaveText('📚 from #book')

    // Rows: the tagged one, the one with its own, one with neither; and a link to the first.
    await notebook(page)
    await expect(icon(page, DUNES)).toHaveText('📚')
    await expect(icon(page, RIVER)).toHaveText('🧭')
    await expect(icon(page, PLAIN)).toHaveCount(0)
    await expect.poll(() => linkIcon(page, DUNES)).toBe('"📚"')
    await page.screenshot({ path: `${process.env['SHOTS'] ?? 'test-results'}/tag-icon-rows.png` })

    // Its page, and the crumb of a page under it.
    await openRow(page, DUNES, 'The dunes')
    await expect(main(page).locator('.node-icon--title')).toHaveText('📚')
    await openRow(page, CHAPTER, 'First chapter')
    await expect(main(page).locator('.breadcrumb-bar .crumb', { hasText: 'The dunes' }).locator('.node-icon--crumb')).toHaveText('📚')

    // One undo step takes the tag's icon off every node at once, and redo brings it back.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawerOf(ws, BOOK)).not.toContain(':ICON:')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => drawerOf(ws, BOOK)).toContain(':ICON: 📚')
    await notebook(page)
    await expect(icon(page, DUNES)).toHaveText('📚')

    // A node's own wins: picked at its title, where Remove first shows once it has one.
    await openRow(page, DUNES, 'The dunes')
    await main(page).locator('.node-icon--title').click()
    await expect(page.locator('.emoji-panel.is-drawn')).toBeVisible()
    await expect(page.locator('.emoji-panel-remove')).toHaveCount(0)
    await page.keyboard.type('compass')
    await expect(page.locator('.emoji-panel [role="row"] [frimousse-emoji]').first()).toHaveText('🧭')
    await page.keyboard.press('Enter')
    await expect(main(page).locator('.node-icon--title')).toHaveText('🧭')
    await main(page).locator('.node-icon--title').click()
    await page.locator('.emoji-panel-remove').click()
    await expect(main(page).locator('.node-icon--title')).toHaveText('📚')

    // Remove on the tag: its nodes draw none again.
    await gotoSection(page, 'Tags')
    await openRow(page, BOOK, 'book')
    await setting(page).click()
    await page.locator('.emoji-panel-remove').click()
    await expect(setting(page)).toHaveText('None')
    await notebook(page)
    await expect(icon(page, DUNES)).toHaveCount(0)
    await expect(icon(page, RIVER)).toHaveText('🧭')
    await expect.poll(() => linkIcon(page, DUNES)).toBe('none')
  } finally {
    await ws.close()
  }
})

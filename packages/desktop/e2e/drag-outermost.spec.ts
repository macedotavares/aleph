// A selection that holds a row and a row under it, dragged (backlog #2307): only its outermost rows move on
// their own, so the row underneath goes with the row above it and stays under it. Before, every selected row
// moved on its own, and the child landed beside its parent. Within the outline, onto a tab and with Option
// held, one undo step each, the nesting read in the files.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { rowWithText } from './rows.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'

const id = (n: number) => `0d230700-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const TENT = id(2)

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Packing
${drawer(id(1))}**** Tent
${drawer(TENT)}***** Pegs
${drawer(id(3))}****** Mallet
${drawer(id(4))}**** Stove
${drawer(id(5))}*** Trip plans
${drawer(id(6))}**** Book the cabin
${drawer(id(7))}`

const org = (ws: Workspace) => withoutPropertyDrawers(workspaceText(ws.dir))
/** The file's lines from the page `from` up to the next one, or the end of Home. */
const under = (ws: Workspace, from: string) => {
  const text = org(ws)
  const start = text.indexOf(`*** ${from}\n`)
  const body = start + `*** ${from}\n`.length
  const next = text.slice(body).search(/^\*{2,3} /m)
  return next < 0 ? text.slice(start) : text.slice(start, body + next)
}

const NESTED = '*** Packing\n**** Tent\n***** Pegs\n****** Mallet\n**** Stove\n'
const TRIPS = '*** Trip plans\n**** Book the cabin\n'
const CARRIED = `${TRIPS}**** Tent\n***** Pegs\n****** Mallet\n`

const selected = (page: Page) => page.locator('.app-main .outline-item-row.is-selected')
const dimmed = (page: Page) => page.locator('.app-main .outline-item-row.is-drag-source')
const bar = (page: Page) => page.locator('.main-titlebar .titlebar-tab')
const tab = (page: Page, title: string) => bar(page).filter({ has: page.locator('.titlebar-tab-title', { hasText: new RegExp(`^${title}$`) }) })
const front = (page: Page) => page.locator('.main-titlebar .titlebar-tab.is-active .titlebar-tab-title')

const centre = async (el: Locator) => {
  const box = present(await el.boundingBox())
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const bulletOf = (page: Page, title: string) => rowWithText(page, title).locator('.outline-item-bullet').first()

/** The Notebook with every row open. */
async function open(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  for (const title of ['Packing', 'Tent', 'Pegs', 'Trip plans']) {
    const row = rowWithText(page, title)
    await expect(row).toBeVisible()
    if ((await row.locator('.outline-item-bullet[data-collapsed]').count()) > 0) {
      await row.locator('.block-editor-input').click()
      await page.keyboard.press('ControlOrMeta+ArrowDown')
      await page.keyboard.press('Escape')
    }
  }
  await expect(rowWithText(page, 'Mallet')).toBeVisible()
  await expect(rowWithText(page, 'Book the cabin')).toBeVisible()
}

/** Cmd+click on the blank end of each row: those rows alone are selected. */
async function select(page: Page, ...titles: string[]): Promise<void> {
  for (const title of titles) {
    const row = rowWithText(page, title)
    const box = present(await row.boundingBox())
    await row.click({ modifiers: ['ControlOrMeta'], position: { x: box.width - 4, y: box.height / 2 } })
  }
  await expect(selected(page)).toHaveCount(titles.length)
}

/** Presses `title`'s bullet and carries it to (x, y), the button still down. */
async function carry(page: Page, title: string, to: { x: number; y: number }): Promise<void> {
  const from = await centre(bulletOf(page, title))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
}

/** Just under the row `title`, at its own depth. */
async function after(page: Page, title: string): Promise<{ x: number; y: number }> {
  const bullet = await centre(bulletOf(page, title))
  const row = present(await rowWithText(page, title).boundingBox())
  return { x: bullet.x, y: row.y + row.height - 3 }
}

/** A tab behind, on the page of the row `title`, with the Notebook in front again. */
async function tabBehind(page: Page, title: string): Promise<void> {
  await rowWithText(page, title).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
  await expect(front(page)).toHaveText(title)
  await tab(page, 'Notebook').locator('.titlebar-tab-title').click()
  await expect(front(page)).toHaveText('Notebook')
  await expect(rowWithText(page, 'Mallet')).toBeVisible()
}

/** The rows are done moving on their springs, so a click lands where its row was read. */
async function still(page: Page): Promise<void> {
  await expect(dimmed(page)).toHaveCount(0)
  await page.waitForFunction(() => [...document.querySelectorAll('.outline-item')].every((el) => getComputedStyle(el).transform === 'none'))
  await page.waitForTimeout(300)
}

async function undo(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
}

test('within the outline: the rows under a selected row stay under it, the others keep their order, and one undo puts all back', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await open(page)
    await select(page, 'Tent', 'Pegs', 'Stove')
    await carry(page, 'Pegs', await after(page, 'Book the cabin'))
    // Every selected row is dimmed, the one that rides along among them, and the ghost counts the two that move on their own.
    await expect(dimmed(page)).toHaveCount(3)
    await expect(page.locator('.outliner-dnd-ghost-label')).toHaveText('Tent')
    await expect(page.locator('.outliner-dnd-ghost-count')).toHaveText('+1')
    await page.mouse.up()

    await expect.poll(() => under(ws, 'Trip plans')).toBe(`${CARRIED}**** Stove\n`)
    expect(under(ws, 'Packing')).toBe('*** Packing\n')
    // The caret lands in the first row moved, which ends the selection.
    await expect(rowWithText(page, 'Tent').locator('.block-editor-input')).toBeFocused()
    await expect(selected(page)).toHaveCount(0)

    await undo(page)
    await expect.poll(() => under(ws, 'Packing')).toBe(NESTED)
    expect(under(ws, 'Trip plans')).toBe(TRIPS)
  } finally {
    await ws.close()
  }
})

test('onto a tab: a row and the rows under it arrive nested, with a row between them left out of the selection', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await open(page)
    await tabBehind(page, 'Trip plans')

    // Shift+↑ past the start of a row's text selects the row, and one more the row above it.
    await rowWithText(page, 'Pegs').locator('.block-editor-input').click()
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp')
    await expect(rowWithText(page, 'Tent')).toHaveClass(/is-selected/)
    await expect(rowWithText(page, 'Pegs')).toHaveClass(/is-selected/)
    await carry(page, 'Pegs', await centre(tab(page, 'Trip plans')))
    await page.mouse.up()
    await expect.poll(() => under(ws, 'Trip plans')).toBe(CARRIED)
    expect(under(ws, 'Packing')).toBe('*** Packing\n**** Stove\n')
    await expect(page.locator('.toast')).toContainText('Moved to Trip plans')

    await undo(page)
    await expect.poll(() => under(ws, 'Packing')).toBe(NESTED)
    expect(under(ws, 'Trip plans')).toBe(TRIPS)

    // The grandchild alone beside its grandparent: it stays two levels down.
    await still(page)
    // The undo left the caret in a row, which a Cmd+click would count in.
    await page.mouse.click(1100, 700)
    await select(page, 'Tent', 'Mallet')
    await carry(page, 'Mallet', await centre(tab(page, 'Trip plans')))
    await page.mouse.up()
    await expect.poll(() => under(ws, 'Trip plans')).toBe(CARRIED)
    await expect(page.locator('.toast').last()).toContainText('Moved to Trip plans')
  } finally {
    await ws.close()
  }
})

test('with Option: the outermost rows alone are placed again, and one undo takes the places away', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await open(page)
    await select(page, 'Tent', 'Pegs')
    await carry(page, 'Pegs', await after(page, 'Book the cabin'))
    await page.keyboard.down('Alt')
    const to = await after(page, 'Book the cabin')
    await page.mouse.move(to.x, to.y, { steps: 2 })
    await page.mouse.up()
    await page.keyboard.up('Alt')

    // Tent has a second place under Trip plans, and Pegs has none of its own there.
    await expect.poll(() => under(ws, 'Trip plans')).toBe(`${TRIPS}**** [[id:${TENT}][Tent]]\n`)
    expect(org(ws)).not.toContain(`[[id:${id(3)}]`)

    await undo(page)
    await expect.poll(() => under(ws, 'Trip plans')).toBe(TRIPS)
    expect(under(ws, 'Packing')).toBe(NESTED)
  } finally {
    await ws.close()
  }
})

test('into the side pane: a selection dragged by the row underneath arrives nested', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await open(page)
    await rowWithText(page, 'Trip plans').locator('.block-editor-input').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    const cabin = page
      .locator('.side-pane .outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^Book the cabin$/ }) })
      .first()
    await expect(cabin).toBeVisible()

    await select(page, 'Tent', 'Pegs')
    const bullet = await centre(cabin.locator('.outline-item-bullet').first())
    const row = present(await cabin.boundingBox())
    await carry(page, 'Pegs', { x: bullet.x, y: row.y + row.height - 3 })
    await page.mouse.up()
    await expect.poll(() => under(ws, 'Trip plans')).toBe(CARRIED)
    expect(under(ws, 'Packing')).toBe('*** Packing\n**** Stove\n')
    // The selection in the page the rows left ends with the drop, as a tab's drop ends it.
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

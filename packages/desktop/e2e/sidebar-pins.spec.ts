// The sidebar's rows are the outline's row (R4, docs/plans/r4-pinned-rows.md;
// the answers of 2026-11-13 and 2026-11-16): a pin reads with its kind's
// glyph and its tags' colour, its name alone; a press on the name opens the
// node; an open pin lists its rows, or a search's results, and nothing else;
// its menu is the node's own, Unpin in it and Delete left out; and a pin
// drags to a new place along Pinned, the others moving aside, one undo step.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { centreBelow, elementInk, textInk } from './ink.js'
import { gotoSection, launchOn, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

// The app's clock starts on a day of the fixture's year, so its dates read without one (docs/plans/app-clock.md).
const NOW = '2026-11-17T10:00:00'
const launch = launchOn(NOW)

const STAMP = '[2026-11-16 Mon 09:00]'
const { drawer } = madeAt(STAMP)
const query = (clause: string) => `:KIND: search\n:QUERY: {"filter":{"kind":"all","children":[${clause}]}}\n`
const ALPHA = 'sp000000-0000-4000-a000-000000000001'
const TASKS = 'sp000000-0000-4000-a000-000000000002'
const MEET = 'sp000000-0000-4000-a000-000000000003'
const CAPS = 'sp000000-0000-4000-a000-000000000004'
const PLAIN = 'sp000000-0000-4000-a000-000000000005'
const DAY = 'sp000000-0000-4000-a000-000000000013'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Project Alpha
${drawer(ALPHA)}**** a step
**** another step  :alpha:
*** Open tasks
${drawer(TASKS, query('{"kind":"task","state":"todo"}'))}*** TODO Draft the brief
*** TODO Call the plumber
*** Meeting with Ana  :alpha:
${drawer(MEET)}*** NOTES 2026
${drawer(CAPS)}*** Plain page
${drawer(PLAIN)}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${ALPHA}][Project Alpha]]
*** [[id:${TASKS}][Open tasks]]
*** [[id:${MEET}][Meeting with Ana]]
*** [[id:${CAPS}][NOTES 2026]]
*** [[id:${PLAIN}][Plain page]]
*** [[id:${DAY}][25]]
** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
${drawer('sp000000-0000-4000-a000-000000000011')}**** 2026-09 September
${drawer('sp000000-0000-4000-a000-000000000012')}***** 2026-09-25 Friday
${drawer(DAY)}****** Something happened
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** alpha
${drawer('sp000000-0000-4000-a000-0000000000a1', ':COLOR: teal\n')}`

const pinned = (page: Page) => page.locator('.sidebar-section', { has: page.locator('.sidebar-section-title', { hasText: 'Pinned' }) })
/** A pin's own row, by its name. */
const pinRow = (page: Page, name: string): Locator =>
  pinned(page).locator('.sidebar-pin > .outline-item > .outline-item-row', { has: page.locator('.sidebar-row-name', { hasText: new RegExp(`^${name}$`) }) })
/** The pins' names, in order. */
const pinNames = (page: Page) => pinned(page).locator('.sidebar-pin > .outline-item > .outline-item-row .sidebar-row-name').allTextContents()
/** A pin, its own row and the rows under it, by its name. */
const pin = (page: Page, name: string): Locator =>
  pinned(page).locator('.sidebar-pin').filter({ has: page.locator('.outline-item-row .sidebar-row-name', { hasText: new RegExp(`^${name}$`) }) })
/** The menu a right-click on `row` opens: its entries, by label. */
async function menuOf(page: Page, row: Locator): Promise<string[]> {
  await row.click({ button: 'right' })
  await page.locator('.block-context-menu-item').first().waitFor()
  return page.locator('.block-context-menu-item .block-context-menu-label').allTextContents()
}

test('a pin is the outline\'s row: its glyph, its tags\' colour, its name alone, a press opening it', async () => {
  const ws = await launch(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect.poll(() => pinNames(page)).toEqual(['Project Alpha', 'Open tasks', 'Meeting with Ana', 'NOTES 2026', 'Plain page', 'Friday, 25 September'])
    // No tag chips in the sidebar; the tagged pin's bullet takes the tag's colour.
    await expect(pinned(page).locator('.block-tags, .tag-chip')).toHaveCount(0)
    const glyph = (name: string) => pinRow(page, name).locator('.outline-item-toggle').evaluate((el) => getComputedStyle(el).color)
    expect(await glyph('Meeting with Ana')).not.toBe(await glyph('Plain page'))

    // An open search node lists its results alone, without its query panel.
    await pinRow(page, 'Open tasks').locator('.outline-item-bullet').click()
    await expect(pin(page, 'Open tasks').locator('.outline-item-children .sidebar-row-name')).toHaveText(['Call the plumber', 'Draft the brief'])
    await expect(pinned(page).locator('.search-setup-panel')).toHaveCount(0)
    // An open pin lists its rows.
    await pinRow(page, 'Project Alpha').locator('.outline-item-bullet').click()
    await expect(pin(page, 'Project Alpha').locator('.outline-item-children .sidebar-row-name')).toHaveText(['a step', 'another step'])

    // A press on the name opens the node.
    await pinRow(page, 'Meeting with Ana').locator('.sidebar-row-name').click()
    await expect(page.locator('.hoist-title')).toHaveText(['Meeting with Ana'])
  } finally {
    await ws.close()
  }
})

test('a pin\'s menu is the node\'s, with Unpin and no Delete; a row under it keeps Delete', async () => {
  const ws = await launch(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    let labels = await menuOf(page, pinRow(page, 'Project Alpha'))
    expect(labels).toContain('Unpin from sidebar')
    expect(labels).toContain('History')
    expect(labels).toContain('Copy link')
    expect(labels).not.toContain('Delete block')
    await page.keyboard.press('Escape')

    await pinRow(page, 'Project Alpha').locator('.outline-item-bullet').click()
    const step = pinned(page).locator('.outline-item-children .outline-item-row', { has: page.locator('.sidebar-row-name', { hasText: /^a step$/ }) })
    labels = await menuOf(page, step)
    expect(labels).toContain('Delete block')
    expect(labels).toContain('Pin to sidebar')
    await page.keyboard.press('Escape')

    await menuOf(page, pinRow(page, 'Plain page'))
    await page.locator('.block-context-menu-item', { hasText: 'Unpin from sidebar' }).click()
    await expect.poll(() => pinNames(page)).not.toContain('Plain page')
  } finally {
    await ws.close()
  }
})

test('a pin drags to a new place, the press opening nothing, and Cmd+Z puts it back', async () => {
  const ws = await launch(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect.poll(() => pinNames(page)).toContain('Plain page')
    const before = await page.locator('.hoist-title').allTextContents()
    const from = present(await pinRow(page, 'Meeting with Ana').locator('.sidebar-row-name').boundingBox())
    const to = present(await pinRow(page, 'Project Alpha').boundingBox())
    await page.mouse.move(from.x + 10, from.y + from.height / 2)
    await page.mouse.down()
    // Up along Pinned in steps, past Project Alpha's middle.
    const steps = 12
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(from.x + 10, from.y + from.height / 2 + ((to.y + 2 - (from.y + from.height / 2)) * i) / steps)
      await page.waitForTimeout(16)
    }
    await page.mouse.up()
    await expect.poll(() => pinNames(page)).toEqual(['Meeting with Ana', 'Project Alpha', 'Open tasks', 'NOTES 2026', 'Plain page', 'Friday, 25 September'])
    // The press that dragged opened nothing.
    await page.waitForTimeout(300)
    expect(await page.locator('.hoist-title').allTextContents()).toEqual(before)
    // The file keeps the new order.
    await expect.poll(() => {
      const favorites = workspaceText(ws.dir).split('\n** Favorites')[1] ?? ''
      return [...favorites.matchAll(/\[\[id:[^\]]+\]\[([^\]]+)\]\]/g)].map((m) => m[1]).slice(0, 2)
    }).toEqual(['Meeting with Ana', 'Project Alpha'])
    // Settled: no pin left partway.
    await page.waitForTimeout(500)
    const offsets = await pinned(page).locator('.sidebar-pin').evaluateAll((els) => els.map((el) => (el as HTMLElement).style.transform || 'none'))
    expect(offsets.every((t) => t === 'none' || t.includes('translateY(0px)') || t === 'translateY(0px) translateZ(0px)')).toBe(true)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => pinNames(page)).toEqual(['Project Alpha', 'Open tasks', 'Meeting with Ana', 'NOTES 2026', 'Plain page', 'Friday, 25 September'])
  } finally {
    await ws.close()
  }
})

// The sidebar's lists reorder by dragging their heads (your item,
// af85821c): the one dragged follows the pointer, the others move aside, a
// press that dragged folds nothing, and Settings › Sidebar keeps the order.
test('the lists reorder by dragging a head, the press folding nothing, and the order is kept', async () => {
  const ws = await launch(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect.poll(() => pinNames(page)).toContain('Plain page')
    // A node opened, so Recent lists one.
    await pinRow(page, 'Plain page').locator('.sidebar-row-name').click()
    const heads = () => page.locator('.sidebar-lists .sidebar-section-title').allTextContents()
    await expect.poll(heads).toEqual(['Pinned', 'Recent'])
    const head = (name: string) => page.locator('.sidebar-section-head', { has: page.locator('.sidebar-section-title', { hasText: name }) })
    const from = present(await head('Recent').boundingBox())
    const to = present(await head('Pinned').boundingBox())
    await page.mouse.move(from.x + 20, from.y + from.height / 2)
    await page.mouse.down()
    const steps = 14
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(from.x + 20, from.y + from.height / 2 + ((to.y + 2 - (from.y + from.height / 2)) * i) / steps)
      await page.waitForTimeout(16)
    }
    await page.mouse.up()
    await expect.poll(heads).toEqual(['Recent', 'Pinned'])
    await page.waitForTimeout(300)
    await expect(head('Recent')).toHaveAttribute('aria-expanded', 'true')
    await expect(head('Pinned')).toHaveAttribute('aria-expanded', 'true')
    await expect.poll(() => {
      const settings = JSON.parse(readFileSync(join(ws.dir, '.aleph', 'settings.json'), 'utf8')) as { sidebar?: { sections?: Array<{ id: string }> } }
      return settings.sidebar?.sections?.map((s) => s.id)
    }).toEqual(['recent', 'pinned'])
    // A press with no drag still folds its list.
    await head('Pinned').click()
    await expect(head('Pinned')).toHaveAttribute('aria-expanded', 'false')
  } finally {
    await ws.close()
  }
})

test('a pin opening leaves the pins below it in their places', async () => {
  const ws = await launch(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await pinRow(page, 'Project Alpha').locator('.outline-item-bullet').click()
    await page.waitForTimeout(700)
    // Each pin starts where the one above it ends, give or take its 1px gap.
    const boxes = await pinned(page).locator('.sidebar-pin').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom }
    }))
    for (let i = 1; i < boxes.length; i++) expect(Math.abs(present(boxes[i]).top - present(boxes[i - 1]).bottom)).toBeLessThan(2)
  } finally {
    await ws.close()
  }
})

for (const theme of ['light', 'dark'] as const) {
  test(`a sidebar row's bullet sits on its name's line, ${theme}`, async () => {
    const ws = await launch(ORG)
    const { page } = ws
    try {
      await gotoSection(page, 'Notebook')
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.mouse.move(700, 500)
      await page.waitForTimeout(300)
      const row = pinRow(page, 'NOTES 2026')
      const text = await textInk(page, row.locator('.sidebar-row-name'), 'NOTES 2026')
      const bullet = await elementInk(page, row.locator('.outline-item-bullet'), 0)
      expect(Math.abs(centreBelow(bullet, text))).toBeLessThanOrEqual(0.75)
    } finally {
      await ws.close()
    }
  })
}

// A formula's resting view and a built row's text were drawn again under the sidebar's own name (backlog #2360).
test('a pinned formula, and a row its tag builds, take one line: the name once, a formula with its value', async () => {
  const at = (n: number) => `sp000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`
  const LONG = 'Total of the pledges gathered along the quay in spring'
  const ws = await launch(`* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** 8.15
${drawer(at(1))}*** Sum =8+3
${drawer(at(2), ':KIND: formula\n')}*** ${LONG} =8+4
${drawer(at(3), ':KIND: formula\n:ICON: 🏮\n')}*** =8+5
${drawer(at(4), ':KIND: formula\n')}*** Kickoff  :meeting:
${drawer(at(5))}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}*** [[id:${at(2)}][Sum]]
*** [[id:${at(3)}][Long]]
*** [[id:${at(4)}][Bare]]
*** [[id:${at(5)}][Kickoff]]
** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** meeting
${drawer(at(6), ':TEXT_BY: formula\n')}**** ="Meet: "&THIS
${drawer(at(7), ':KIND: formula\n')}`)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect.poll(() => pinNames(page)).toEqual(['Sum = 11', `${LONG} = 12`, '13', 'Meet: Kickoff'])
    const cells = pinned(page).locator('.sidebar-pin > .outline-item > .outline-item-row .block-title-cell')
    // The name alone is in each cell, on one line, cut with an ellipsis where it doesn't fit.
    expect((await cells.allInnerTexts()).map((t) => t.trim())).toEqual(await pinNames(page))
    const rows = await pinned(page).locator('.sidebar-pin').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
    for (const height of rows) expect(Math.abs(height - present(rows[0]))).toBeLessThan(2)
    const long = pinned(page).locator('.sidebar-row-name').nth(1)
    expect(await long.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true)
    const shots = process.env['E2E_SHOTS']
    if (shots !== undefined) await page.screenshot({ path: join(shots, 'sidebar-formula.png') })
  } finally {
    await ws.close()
  }
})

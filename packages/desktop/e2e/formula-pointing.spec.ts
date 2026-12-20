// Pointing (FX3 step 8, docs/plans/fx3-picking-and-pointing.md 2.9 and
// 2.10), in the packaged app, on an invented page.
//
// While the caret is in a formula at a place that takes a value, a press on
// another row on screen puts a link to that row's node at the caret, and the
// caret stays in the formula. The row, link or title under the pointer that a
// press would link is framed, with the cursor for making a link; one that
// doesn't fit the place is pressed as ever. Once the place is filled, a press
// is an ordinary press again. A bullet folds as ever with the caret kept, a
// press with ⌘ is ordinary, and a pointed press starts no selection, no
// marquee and no drag. The frame stands off the row's ground, from the
// pixels, in both themes.
//
// Where a function takes a node (FX6 step 8,
// docs/plans/fx6-nodes-and-lists.md D10) every row fits, a prose row and a
// node with rows among them, and a press puts in the node's link.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { colourDistance, mainColour, pixelsIn, type Rgb } from './ink.js'
import { drawer } from '../test-support/org-headings.js'
import { present } from '@aleph/shared'

const GROCERIES = 'f3800000-0000-4000-a000-000000000001'
const N1240 = 'f3800000-0000-4000-a000-000000000002'
const N815 = 'f3800000-0000-4000-a000-000000000003'
const N2300 = 'f3800000-0000-4000-a000-000000000004'
const PROSE = 'f3800000-0000-4000-a000-000000000005'
const SUMMER = 'f3800000-0000-4000-a000-000000000006'

const TREE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Groceries
${drawer(GROCERIES)}**** 12.40
${drawer(N1240)}**** 8.15
${drawer(N815)}**** 23.00
${drawer(N2300)}*** Groceries for the weekend with [[id:${SUMMER}][Summer trip]]
${drawer(PROSE)}*** Summer trip
${drawer(SUMMER)}*** Rent =800
${drawer('f3800000-0000-4000-a000-000000000007', ':KIND: formula\n')}*** a plain line
${drawer('f3800000-0000-4000-a000-000000000008')}`

const TARGET = '.is-pointing-target'
const row = (page: Page, id: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${id}"]`).first()
const text = (page: Page, id: string) => row(page, id).locator('.block-editor-input')
const cell = (page: Page, id: string) => row(page, id).locator('.block-title-cell')
const editing = (page: Page) => page.locator('.app-main .block-editor-input:focus')
const editingText = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement).textContent.replace(/\u200B/g, ''))

/** The page in the Notebook, Groceries opened unless `folded` (a node with children loads folded). */
async function onPage(fn: (page: Page) => Promise<void>, { folded = false } = {}) {
  const ws = await launchWith(TREE)
  try {
    await gotoSection(ws.page, 'Notebook')
    await expect(text(ws.page, PROSE)).toBeVisible()
    if (!folded) {
      await row(ws.page, GROCERIES).locator('.outline-item-bullet').click()
      await expect(text(ws.page, N2300)).toBeVisible()
    }
    await fn(ws.page)
  } finally {
    await ws.close()
  }
}

/** A new formula row under the last line, `typed` typed after its `=`. */
async function formula(page: Page, typed: string): Promise<void> {
  await page
    .locator('.app-main .block-editor-input', { hasText: /^a plain line\u200B?$/ })
    .first()
    .click()
  await page.keyboard.press('ControlOrMeta+ArrowRight')
  await page.keyboard.press('Enter')
  await expect.poll(() => editingText(page)).toBe('')
  await page.keyboard.type('=')
  await expect(page.locator('.app-main .outline-item-row:has(.block-editor-input:focus) [data-glyph]')).toHaveAttribute('data-glyph', 'formula')
  await page.keyboard.type(typed)
  await expect.poll(() => editingText(page)).toBe(`=${typed}`)
}

/** The pointer moves onto `el` and rests there until it is framed, as a person's hand passes over a row before pressing it. */
async function pointAt(el: Locator, framed: Locator = el): Promise<void> {
  await el.hover()
  await expect(framed).toHaveClass(/(^| )is-pointing-target( |$)/)
}

test('=SUM( then a click on 23.00 links it; the formula keeps the focus, no other row edits; ) and Esc show 23', async () => {
  await onPage(async (page) => {
    await formula(page, 'SUM(')
    await pointAt(text(page, N2300), cell(page, N2300))
    await text(page, N2300).click()
    await expect(editing(page).locator('.inline-link')).toHaveText('23.00')
    await expect.poll(() => editingText(page)).toBe('=SUM(23.00')
    await expect(editing(page)).toHaveCount(1)
    // The link landed and the place is filled: the frame is gone.
    await expect(page.locator(TARGET)).toHaveCount(0)
    await page.keyboard.type(')')
    await page.keyboard.press('Escape')
    await expect(page.locator('.app-main .formula-rest .formula-value', { hasText: /^23$/ })).toHaveCount(1)
  })
})

test('with the place filled, a click on 12.40 puts the caret there', async () => {
  await onPage(async (page) => {
    await formula(page, 'SUM(')
    await pointAt(text(page, N2300), cell(page, N2300))
    await text(page, N2300).click()
    await expect.poll(() => editingText(page)).toBe('=SUM(23.00')
    await text(page, N1240).hover()
    // Past the time an answer takes, nothing is framed.
    await page.waitForTimeout(300)
    await expect(page.locator(TARGET)).toHaveCount(0)
    await text(page, N1240).click()
    await expect.poll(() => editingText(page)).toBe('12.40')
  })
})

test('in a number place 12.40 is framed with the alias cursor and the prose row is not; a click on the prose row is ordinary', async () => {
  await onPage(async (page) => {
    await formula(page, '1+')
    await pointAt(text(page, N1240), cell(page, N1240))
    const box = present(await text(page, N1240).boundingBox())
    const cursor = await page.evaluate(
      ([x, y]) => {
        const under = document.elementFromPoint(x ?? 0, y ?? 0)
        return under === null ? '' : getComputedStyle(under).cursor
      },
      [box.x + box.width / 2, box.y + box.height / 2],
    )
    expect(cursor).toBe('alias')
    await text(page, PROSE).hover({ position: { x: 8, y: 6 } })
    await page.waitForTimeout(300)
    await expect(page.locator(TARGET)).toHaveCount(0)
    await text(page, PROSE).click({ position: { x: 8, y: 6 } })
    await expect.poll(() => editingText(page)).toBe('Groceries for the weekend with Summer trip')
  })
})

test('a click on a link inside the prose row, where any value is taken, links the link’s node', async () => {
  await onPage(async (page) => {
    await formula(page, '')
    const link = row(page, PROSE).locator('.inline-link')
    await pointAt(link)
    await link.click()
    await expect(editing(page).locator('.inline-link')).toHaveText('Summer trip')
    await expect.poll(() => editingText(page)).toBe('=Summer trip')
  })
})

test('a click on a folded node’s bullet unfolds it and the caret stays in the formula; a click on a child then links it', async () => {
  await onPage(
    async (page) => {
      await expect(text(page, N815)).toBeHidden()
      await formula(page, 'SUM(')
      await row(page, GROCERIES).locator('.outline-item-bullet').click()
      await expect(text(page, N815)).toBeVisible()
      await expect(editing(page)).toHaveCount(1)
      await expect.poll(() => editingText(page)).toBe('=SUM(')
      await pointAt(text(page, N815), cell(page, N815))
      await text(page, N815).click()
      await expect(editing(page).locator('.inline-link')).toHaveText('8.15')
      await expect.poll(() => editingText(page)).toBe('=SUM(8.15')
    },
    { folded: true },
  )
})

test('a ⌘-click on a row that fits is ordinary', async () => {
  await onPage(async (page) => {
    await formula(page, 'SUM(')
    const formulaRow = page.locator('.app-main .outline-item-row:has(.block-editor-input:focus)')
    const id = present(await formulaRow.getAttribute('data-row-block-id'))
    await pointAt(text(page, N1240), cell(page, N1240))
    await text(page, N1240).click({ modifiers: ['ControlOrMeta'] })
    // The row is selected, as a ⌘-click selects it, and no link went in.
    await expect(row(page, N1240)).toHaveClass(/(^| )is-selected( |$)/)
    await expect(row(page, id).locator('.inline-link')).toHaveCount(0)
  })
})

test('a pointed press, dragged, starts no selection, no marquee and no drag', async () => {
  await onPage(async (page) => {
    await formula(page, 'SUM(')
    await pointAt(text(page, N2300), cell(page, N2300))
    const box = present(await text(page, N2300).boundingBox())
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 60, { steps: 8 })
    await expect(page.locator('.outliner-dnd-ghost')).toHaveCount(0)
    await expect(page.locator('.outliner-marquee')).toHaveCount(0)
    await page.mouse.up()
    await expect.poll(() => editingText(page)).toBe('=SUM(23.00')
    await expect(page.locator('.app-main .outline-item-row.is-selected')).toHaveCount(0)
    await expect(page.locator('.outliner-dnd-ghost')).toHaveCount(0)
    expect(await page.evaluate(() => document.getSelection()?.isCollapsed)).toBe(true)
  })
})

test('undo takes the pointed link out with its typing run', async () => {
  await onPage(async (page) => {
    await formula(page, 'SUM(')
    await pointAt(text(page, N2300), cell(page, N2300))
    await text(page, N2300).click()
    await expect.poll(() => editingText(page)).toBe('=SUM(23.00')
    await page.keyboard.press('ControlOrMeta+z')
    await expect(editing(page).locator('.inline-link')).toHaveCount(0)
    // One step takes out the run typed after `=` with the link; the `=` that made the row a formula is a step of its own.
    await expect.poll(() => editingText(page)).toBe('=')
  })
})

test('where a node goes, a prose row and a node with rows are framed, and a click links each as itself (FX6)', async () => {
  await onPage(async (page) => {
    await formula(page, 'COUNTA(REFS(')
    // A row of words fits no number's place; a node's place takes it.
    await pointAt(text(page, SUMMER), cell(page, SUMMER))
    await text(page, SUMMER).click()
    await expect(editing(page).locator('.inline-link')).toHaveText('Summer trip')
    await expect.poll(() => editingText(page)).toBe('=COUNTA(REFS(Summer trip')
    await expect(page.locator(TARGET)).toHaveCount(0)
    await page.keyboard.type('))')
    await page.keyboard.press('Escape')
    // One row links Summer trip in its text.
    await expect(page.locator('.app-main .formula-rest .formula-value', { hasText: /^1$/ })).toHaveCount(1)

    // A node with rows goes in as its link: no SUM is written around it.
    await formula(page, 'COUNTA(DESCENDANTS(')
    await pointAt(text(page, GROCERIES), cell(page, GROCERIES))
    await text(page, GROCERIES).click()
    await expect.poll(() => editingText(page)).toBe('=COUNTA(DESCENDANTS(Groceries')
    await expect(editing(page)).toHaveCount(1)
    await page.keyboard.type('))')
    await page.keyboard.press('Escape')
    await expect(page.locator('.app-main .formula-rest .formula-value', { hasText: /^3$/ })).toHaveCount(1)
  })
})

/** The ink of the frame: the pixel farthest from `ground` in `area`. */
async function frameInk(page: Page, area: { x: number; y: number; width: number; height: number }, ground: Rgb): Promise<number> {
  const px = await pixelsIn(page, area)
  let far = 0
  for (let y = area.y; y < area.y + area.height; y += 1 / px.scale) {
    for (let x = area.x; x < area.x + area.width; x += 1 / px.scale) far = Math.max(far, colourDistance(px.at(x, y), ground))
  }
  return far
}

test('the frame stands off the row’s ground, in both themes', async () => {
  await onPage(async (page) => {
    await formula(page, '1+')
    // 12.40 is its list's first row, flush with the top of the fold's box: its frame keeps its top line.
    const framed = cell(page, N1240)
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(500)
      // Off the row first, so the strips read as the ground alone.
      await text(page, PROSE).hover({ position: { x: 8, y: 6 } })
      await expect(page.locator(TARGET)).toHaveCount(0)
      const box = present(await framed.boundingBox())
      const ground = await mainColour(page, box)
      // The frame's left line stands 4 px before the text, its top line 1 px inside the row.
      const strips = {
        left: { x: box.x - 6, y: box.y + 4, width: 5, height: box.height - 8 },
        top: { x: box.x + 8, y: box.y, width: Math.min(box.width - 16, 200), height: 2 },
      }
      for (const [side, area] of Object.entries(strips)) {
        const before = await frameInk(page, area, ground)
        await pointAt(text(page, N1240), framed)
        const after = await frameInk(page, area, ground)
        await text(page, PROSE).hover({ position: { x: 8, y: 6 } })
        await expect(page.locator(TARGET)).toHaveCount(0)
        console.log(`the frame's ${side} line off the row’s ground, ${theme}: ${after.toFixed(3)} OKLab (the same strip unframed ${before.toFixed(3)})`)
        expect(before, `the ${side} strip unframed, ${theme}`).toBeLessThan(0.07)
        expect(after, `the frame's ${side} line, ${theme}`).toBeGreaterThanOrEqual(0.07)
      }
    }
  })
})

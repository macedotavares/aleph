// Page tabs and the card view (docs/plans/page-layouts.md, backlog #49 and
// #1583): Layout in View…'s other two values, kept in the file as
// `:LAYOUT: tabs` and `:LAYOUT: cards`. As tabs, a node's children are a
// strip under its title, ending in + Add tab, the chosen child's row open
// below as a heading, the choice remembered on this computer. As cards, its
// children are a grid of cards, each the child's own row, closed, with its
// first fields; a click on a card's empty part opens its page; a card drags
// to a new place in reading order. Both themes are looked at, and the marks
// beside text measured from the pixels.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { centreBelow, elementInk, textInk } from './ink.js'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { editorWithText, rowOf } from './rows.js'

const SHELF = 'pl000000-0000-4000-a000-000000000001'
const SEEDS = 'pl000000-0000-4000-a000-000000000011'
const READING = 'pl000000-0000-4000-a000-000000000012'
const LOOSE = 'pl000000-0000-4000-a000-000000000013'
const STATUS = 'pl000000-0000-4000-a000-000000000020'
const OPTIONS = 'pl000000-0000-4000-a000-000000000021'
const TODO = 'pl000000-0000-4000-a000-000000000022'
const DOING = 'pl000000-0000-4000-a000-000000000023'
const id = (n: number) => `pl000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Shelf
${drawer(SHELF)}**** 🌱 Seeds
${drawer(SEEDS, `:status: [[id:${TODO}][To do]]\n`)}***** Tomatoes
${drawer(id(1))}***** Basil
${drawer(id(2))}**** Reading
${drawer(READING, `:status: [[id:${DOING}][Doing]]\n`)}***** A long book
${drawer(id(3))}**** Loose note
${drawer(LOOSE)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(STATUS, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}**** Options
${drawer(OPTIONS, ':KIND: options\n')}***** To do
${drawer(TODO)}***** Doing
${drawer(DOING)}`

const withLayout = (layout: string) => SOURCE.replace(drawer(SHELF), drawer(SHELF, `:LAYOUT: ${layout}\n`))

const drawerOf = (ws: Workspace, blockId: string): string => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${blockId}`)
  return at === -1 ? '' : text.slice(at, text.indexOf(':END:', at))
}

const main = (page: Page): Locator => page.locator('.app-main:not(.app-main--side)')
const tabs = (page: Page) => main(page).locator('.node-tabs-strip .titlebar-tab')

async function openShelf(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await rowOf(page, SHELF).locator('.outline-item-bullet').first().dblclick()
  await expect(main(page).locator('.hoist-title')).toHaveText(['Shelf'])
}

async function chooseLayout(page: Page, label: 'Outline' | 'Tabs' | 'Cards'): Promise<void> {
  const panel = page.locator('.view-panel-body').first()
  if (!(await panel.isVisible())) await page.locator('.page-view-button').click()
  await panel
    .getByRole('radio', { name: label })
    .or(panel.locator('button', { hasText: label }))
    .first()
    .click()
  await page.waitForFunction(() => !document.documentElement.classList.contains('view-fading'))
  if (await panel.isVisible()) await page.locator('.page-view-button').click()
  await expect(panel).toBeHidden()
  // The rows settle where the panel was.
  await page.waitForTimeout(400)
}

/** The open tab: its heading's text, and the rows under it. */
const panel = (page: Page) =>
  page.evaluate(() => {
    const item = document.querySelector('.app-main:not(.app-main--side) .node-tabs-panel .outline-item.tab-panel-row')
    const text = (el: Element | null) => (el?.querySelector('.block-editor-input[data-block-id]')?.textContent ?? '').replace('​', '').trim()
    return {
      heading: text(item?.querySelector(':scope > .outline-item-row') ?? null),
      rows: [...(item?.querySelectorAll(':scope > .outline-item-children .outline-item-row[data-parent-block-id]') ?? [])]
        .filter((r) => (r as HTMLElement).dataset.parentBlockId === item?.querySelector(':scope > .outline-item-row')?.getAttribute('data-row-block-id'))
        .map((r) => text(r)),
    }
  })

async function theme(page: Page, t: 'light' | 'dark'): Promise<void> {
  await page.evaluate((v) => {
    document.documentElement.setAttribute('data-theme', v)
  }, t)
}

test('Tabs in View…: the children as a strip, one open below, the choice kept, + Add tab, and back to the outline', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await openShelf(page)
    await chooseLayout(page, 'Tabs')
    await expect.poll(() => drawerOf(ws, SHELF)).toContain(':LAYOUT: tabs')
    await expect(main(page).locator('.view-chip').first()).toContainText('Tabs')

    // Every child is a tab, in your order; the first is open, with its rows.
    await expect(tabs(page)).toHaveText(['🌱 Seeds', 'Reading', 'Loose note'])
    await expect(tabs(page).first()).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => panel(page)).toEqual({ heading: '🌱 Seeds', rows: ['Tomatoes', 'Basil'] })
    // The other children's rows are not drawn.
    await expect(editorWithText(page, 'A long book')).toHaveCount(0)

    // Another tab opens below; the choice holds when the page is left and opened again.
    await tabs(page).nth(1).click()
    await expect.poll(() => panel(page)).toEqual({ heading: 'Reading', rows: ['A long book'] })
    await gotoSection(page, 'Notebook')
    await openShelf(page)
    await expect.poll(() => panel(page)).toEqual({ heading: 'Reading', rows: ['A long book'] })
    // Nothing of the choice is in the file.
    expect(drawerOf(ws, SHELF)).not.toContain(READING)

    // + Add tab: an empty child at the end, open, its heading taking the caret.
    await main(page).locator('.node-tabs-add').click()
    await expect(tabs(page)).toHaveText(['🌱 Seeds', 'Reading', 'Loose note', 'Untitled'])
    await expect(tabs(page).nth(3)).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.type('Garden plans')
    await expect(tabs(page).nth(3)).toHaveText('Garden plans')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/\*\*\*\* Loose note\n(?:.*\n)*?\*\*\*\* Garden plans\n/)
    // Enter at the heading's end makes its first row, under it.
    await page.keyboard.press('Enter')
    await page.keyboard.type('Dig the beds')
    await expect.poll(() => panel(page)).toEqual({ heading: 'Garden plans', rows: ['Dig the beds'] })
    await expect.poll(() => workspaceText(ws.dir)).toContain('***** Dig the beds')

    // Back to the outline: every row again, the drawer says nothing.
    await page.keyboard.press('Escape')
    await chooseLayout(page, 'Outline')
    await expect.poll(() => drawerOf(ws, SHELF)).not.toContain(':LAYOUT:')
    await expect(main(page).locator('.node-tabs-strip')).toHaveCount(0)
    await expect(rowOf(page, LOOSE)).toBeVisible()
  } finally {
    await ws.close()
  }
})

test('Cards in View…: a grid of closed cards with their fields; a click on a card opens its page', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await openShelf(page)
    await chooseLayout(page, 'Cards')
    await expect.poll(() => drawerOf(ws, SHELF)).toContain(':LAYOUT: cards')
    await expect(main(page).locator('.view-chip').first()).toContainText('Cards')

    const cards = main(page).locator('.card-grid > .outline-item.card-row')
    await expect(cards).toHaveCount(3)
    // Side by side on one line, of one width.
    const boxes = await Promise.all([0, 1, 2].map(async (i) => present(await cards.nth(i).boundingBox())))
    expect(Math.abs(present(boxes[1]).y - present(boxes[0]).y)).toBeLessThanOrEqual(0.5)
    expect(present(boxes[1]).x).toBeGreaterThan(present(boxes[0]).x + present(boxes[0]).width)
    // Closed: the rows under a card are not drawn.
    await expect(editorWithText(page, 'Tomatoes')).toHaveCount(0)
    // Its own fields, a field a line, its name before its value.
    await expect(cards.nth(0).locator('.row-details-field')).toHaveText(['statusTo do'])
    await expect(cards.nth(1).locator('.row-details-field')).toHaveText(['statusDoing'])
    await expect(cards.nth(2).locator('.row-details-field')).toHaveCount(0)

    // A click on the card's empty part opens its page.
    const seeds = present(boxes[0])
    await cards.nth(0).click({ position: { x: seeds.width - 8, y: seeds.height - 6 } })
    await expect(main(page).locator('.hoist-title')).toHaveText(['🌱 Seeds'])
    await expect(editorWithText(page, 'Tomatoes')).toBeVisible()
  } finally {
    await ws.close()
  }
})

test("a row's cards end in a +: it makes a card at the end, the caret in it, and Undo takes it back", async () => {
  // Backlog #1698: only a page of cards had the +, so a card under a row took the caret in the row and Enter.
  const ws = await launchWith(withLayout('cards'))
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const shelf = main(page)
      .locator('.outline-item')
      .filter({ has: rowOf(page, SHELF) })
      .last()
    const fold = rowOf(page, SHELF).locator('.outline-item-toggle').first()
    const cards = shelf.locator('.card-grid > .outline-item.card-row')
    await expect(async () => {
      if ((await cards.count()) === 0) await fold.click()
      await expect(cards).toHaveCount(3, { timeout: 1000 })
    }).toPass()
    const add = shelf.getByRole('button', { name: 'Add block' })
    await expect(add).toHaveCount(1)
    await page.screenshot({ path: `${process.env['SHOTS'] ?? '/tmp'}/row-cards-add.png` })
    await add.click()
    await expect(cards).toHaveCount(4)
    await page.keyboard.type('Compost')
    await expect(cards.last()).toContainText('Compost')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/\*{4} Loose note\n[^*]*\*{4} Compost\n/u)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(async () => {
      if ((await cards.count()) === 4) await page.keyboard.press('ControlOrMeta+z')
      await expect(cards).toHaveCount(3, { timeout: 1000 })
    }).toPass()
    // Folded, the row shows neither its cards nor their +.
    await fold.click()
    await expect(add).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A press on a card's blank opens its page when it is released. Until then
// no caret may stand in the card: a press on the title's blank, right of its
// tags, put one at the end of the title, which showed for the frames before
// the page took over (backlog #1693). The caret's place on every selection
// and focus change, and on every frame, is kept from the press to the page,
// and none holds a caret in the card.
const PROJECT_TAG = 'pl000000-0000-4000-a000-000000000040'
const TAGGED = withLayout('cards')
  .replace('**** 🌱 Seeds', '**** 🌱 Seeds :project:')
  .replace(
    `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}`,
    `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** project\n${drawer(PROJECT_TAG)}`,
  )

/**
 * Presses the right end of the title cell of the card at `index` (or its
 * pill's middle, `on` 'pill'), holds it as
 * a person's press is, and returns the caret's place on every selection and
 * focus change and on every frame from the press to the opened page, whose
 * title is `title` (none to wait for when it is `null`).
 */
async function pressLogOnCard(ws: Workspace, index: number, title: string | null, on: 'blank' | 'pill' = 'blank'): Promise<string[]> {
  const { page } = ws
  await openShelf(page)
  const cards = main(page).locator('.card-grid > .outline-item.card-row')
  await expect(cards.nth(index)).toBeVisible()
  const cell = present(await cards.nth(index).locator('.block-title-cell').first().boundingBox())
  // The cell's right end, past its text and tags.
  let at = { x: cell.x + cell.width - 6, y: cell.y + cell.height / 2 }
  if (on === 'pill') {
    const pill = present(await cards.nth(index).locator('.clone-pill').first().boundingBox())
    at = { x: pill.x + pill.width / 2, y: pill.y + pill.height / 2 }
  }
  await page.evaluate(() => {
    const log: string[] = []
    const note = (what: string) => {
      const sel = window.getSelection()
      const node = sel?.focusNode ?? null
      const el = node instanceof Element ? node : (node?.parentElement ?? null)
      const caret = sel !== null && sel.isCollapsed && el?.closest('[contenteditable="true"]') != null
      const widget = document.activeElement?.closest('[data-pill-widget]') != null
      log.push(`${what}: ${caret ? 'caret' : widget ? 'pill focused' : 'none'}`)
      document.documentElement.dataset['pressLog'] = log.join('|')
    }
    document.addEventListener('selectionchange', () => {
      note('selectionchange')
    })
    document.addEventListener('focusin', () => {
      note('focusin')
    })
    const frame = () => {
      note('frame')
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  // Held as a person's press is, over several frames.
  await page.waitForTimeout(250)
  await page.mouse.up()
  await page.waitForTimeout(800)
  const log = (await page.evaluate(() => document.documentElement.dataset['pressLog'] ?? '')).split('|')
  if (title !== null) await expect(main(page).locator('.hoist-title')).toHaveText([title])
  expect(log.length).toBeGreaterThan(5)
  return log
}

test("a press on the blank of a tagged card's title puts no caret in it, before the click opens the page", async () => {
  const ws = await launchWith(TAGGED)
  try {
    const log = await pressLogOnCard(ws, 0, '🌱 Seeds')
    expect(log.filter((entry) => !entry.endsWith(': none'))).toEqual([])
  } finally {
    await ws.close()
  }
})

// A clone card, a child that is a sole link, rests as a pill whose widget
// fills the title cell and is wider than the pill: a press right of the pill
// focused it and drew the caret after it, and the page did not open (backlog
// #1718). Only a press on the pill's own link is the pill's.
const PEBBLES = 'pl000000-0000-4000-a000-000000000050'
const CLONE_CARD = withLayout('cards')
  .replace(drawer(LOOSE), `${drawer(LOOSE)}**** [[id:${PEBBLES}][Pebbles]]\n${drawer(id(50))}`)
  .replace(
    `** Tags\n`,
    `*** [[id:${PEBBLES}][Pebbles]]\n${drawer(id(51))}** Library\n${drawer('00000000-0000-0000-0000-000000000002')}*** Pebbles\n${drawer(PEBBLES)}** Tags\n`,
  )

test("a press on the blank of a clone card's title puts no caret in it and does not focus its pill, before the click opens the page", async () => {
  const ws = await launchWith(CLONE_CARD)
  try {
    const log = await pressLogOnCard(ws, 3, 'Pebbles')
    expect(log.filter((entry) => !entry.endsWith(': none'))).toEqual([])
  } finally {
    await ws.close()
  }
})

test("a press on a clone card's pill is still the pill's: it takes the focus", async () => {
  const ws = await launchWith(CLONE_CARD)
  try {
    const log = await pressLogOnCard(ws, 3, null, 'pill')
    expect(log).toContain('focusin: pill focused')
  } finally {
    await ws.close()
  }
})

// A layout's switch fades the list into its new dress and gives the window
// back: its wait looked on animation frames, which a view transition holds
// until its update settles, so every switch froze the window for 4 s,
// Chromium's limit (backlog #1646). The fade is over well inside that, each
// way: the save, the wait for the new dress (300 ms at most) and the fade's
// 280 ms.
test('each Layout in View… fades in and gives the window back within 1.5 s of the press', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await openShelf(page)
    const viewPanel = page.locator('.view-panel-body').first()
    const held = async (label: 'Outline' | 'Document' | 'Tabs' | 'Cards'): Promise<number> => {
      if (!(await viewPanel.isVisible())) await page.locator('.page-view-button').click()
      // The fade's start and end, kept on the root as it runs.
      await page.evaluate(() => {
        const root = document.documentElement
        delete root.dataset['fadeFrom']
        delete root.dataset['fadeTo']
        new MutationObserver((_, watch) => {
          const on = root.classList.contains('view-fading')
          if (on && root.dataset['fadeFrom'] === undefined) root.dataset['fadeFrom'] = String(performance.now())
          if (!on && root.dataset['fadeFrom'] !== undefined) {
            root.dataset['fadeTo'] = String(performance.now())
            watch.disconnect()
          }
        }).observe(root, { attributes: true, attributeFilter: ['class'] })
      })
      await viewPanel
        .getByRole('radio', { name: label })
        .or(viewPanel.locator('button', { hasText: label }))
        .first()
        .click()
      await page.waitForFunction(() => document.documentElement.dataset['fadeTo'] !== undefined, null, { timeout: 15_000 })
      return page.evaluate(() => {
        const { fadeFrom, fadeTo } = document.documentElement.dataset
        return Math.round(Number(fadeTo) - Number(fadeFrom))
      })
    }
    const dressed = (cls: string) => main(page).locator(`.outline-item.${cls}`)
    for (const [label, cls] of [
      ['Document', 'doc-row'],
      ['Cards', 'card-row'],
      ['Tabs', 'tab-panel-row'],
      ['Outline', null],
    ] as const) {
      const ms = await held(label)
      expect(ms, `${label}: the window held for ${String(ms)} ms`).toBeLessThan(1500)
      if (cls !== null) await expect(dressed(cls).first()).toBeVisible()
      else await expect(rowOf(page, LOOSE)).toBeVisible()
    }
    await expect.poll(() => drawerOf(ws, SHELF)).not.toContain(':LAYOUT:')
  } finally {
    await ws.close()
  }
})

test('a card dragged onto the right half of the next lands after it, in the file', async () => {
  const ws = await launchWith(withLayout('cards'))
  try {
    const { page } = ws
    await openShelf(page)
    const cards = main(page).locator('.card-grid > .outline-item.card-row')
    await expect(cards).toHaveCount(3)
    const from = present(await cards.nth(0).locator('.outline-item-bullet').first().boundingBox())
    const to = present(await cards.nth(1).boundingBox())
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width * 0.75, to.y + to.height / 2, { steps: 12 })
    // The line stands upright between the cards.
    await expect(page.locator('.outliner-dnd-indicator.is-upright')).toHaveCount(1)
    await page.mouse.up()
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/\*\*\*\* Reading\n(?:.*\n)*?\*\*\*\* 🌱 Seeds\n(?:.*\n)*?\*\*\*\* Loose note\n/)
  } finally {
    await ws.close()
  }
})

for (const t of ['light', 'dark'] as const) {
  test(`tabs and cards in the ${t} theme: screenshots, and + beside Add tab, a card's bullet beside its text`, async () => {
    const ws = await launchWith(withLayout('tabs'))
    try {
      const { page } = ws
      await theme(page, t)
      await openShelf(page)
      await expect(tabs(page)).toHaveCount(3)
      await page.mouse.move(5, 5)
      await page.screenshot({ path: `${process.env['SHOTS'] ?? '/tmp'}/page-tabs-${t}.png` })
      // The + and its words: centred on one line.
      const add = main(page).locator('.node-tabs-add')
      const plus = await elementInk(page, add.locator('svg'), 0)
      const words = await textInk(page, add, 'A')
      expect(Math.abs(centreBelow(plus, words)), `+ in ${t}`).toBeLessThanOrEqual(0.75)

      await chooseLayout(page, 'Cards')
      const cards = main(page).locator('.card-grid > .outline-item.card-row')
      await expect(cards).toHaveCount(3)
      await page.mouse.move(5, 5)
      await page.screenshot({ path: `${process.env['SHOTS'] ?? '/tmp'}/page-cards-${t}.png` })
      const row = cards.nth(1).locator('.outline-item-row').first()
      const bullet = await elementInk(page, row.locator('.outline-item-bullet').first(), 0)
      const text = await textInk(page, row.locator('.block-editor-input'), 'R')
      expect(Math.abs(centreBelow(bullet, text)), `card bullet in ${t}`).toBeLessThanOrEqual(0.75)
    } finally {
      await ws.close()
    }
  })
}

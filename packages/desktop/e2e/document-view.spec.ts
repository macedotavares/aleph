// The document view (docs/plans/document-view.md, backlog #133): Layout in
// View… reads a node's rows as continuous text. A row with rows under it is a
// heading at its depth, smaller at each level; a row with none a paragraph; no
// bullets, no indent; every row open, a clone's text and its rows included.
// Each paragraph is the row's own editor: an edit, Enter, Backspace and Tab
// are the outline's, saved and undone as everywhere. A search node's results
// read as paragraphs of their own text. Kept in the file as `:LAYOUT:`; the
// outline writes nothing. A task's box sits on its heading's or paragraph's
// line, measured from the pixels in both themes.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { centreBelow, elementInk, textInk } from './ink.js'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { editorWithText, rowOf } from './rows.js'

const ESSAY = 'dv000000-0000-4000-a000-000000000001'
const SHARED = 'dv000000-0000-4000-a000-000000000002'
const RESULTS = 'dv000000-0000-4000-a000-000000000003'
const id = (n: number) => `dv000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A shared idea
${drawer(SHARED)}**** Its own row
${drawer(id(20))}*** Essay
${drawer(ESSAY)}**** Intro
${drawer(id(1))}**** Part one
${drawer(id(2))}***** First point
${drawer(id(3))}***** Details
${drawer(id(4))}****** Deep
${drawer(id(5))}******* Deeper
${drawer(id(6))}******** Leaf
${drawer(id(7))}**** TODO Plan the launch
${drawer(id(8))}***** TODO Book the hall
${drawer(id(9))}**** [[id:${SHARED}]]
*** Pointed results
${drawer(RESULTS, ':KIND: search\n:QUERY: {"filter":{"kind":"text","text":"point"}}\n:LAYOUT: document\n')}`

const drawerOf = (ws: Workspace, blockId: string): string => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${blockId}`)
  return at === -1 ? '' : text.slice(at, text.indexOf(':END:', at))
}

const main = (page: Page): Locator => page.locator('.app-main:not(.app-main--side)')

/** Each row shown under the page, in order: its text and its dress. */
const dress = (page: Page) =>
  page.evaluate(() =>
    // A row's text, its editor's or, for a clone resting as its pill, the pill's.
    [...document.querySelectorAll('.app-main:not(.app-main--side) .outline-item-row[data-row-block-id] > .block-title-cell')]
      .filter((el) => el.closest('.hoist-title, .block-properties-section, .search-setup-panel') === null)
      .map((el) => {
        const row = el.closest('.outline-item-row')
        const cls = row?.closest('.outline-item')?.className ?? ''
        const depth = /doc-depth-(\d)/.exec(cls)?.[1]
        const text = (el.querySelector('.block-editor-input[data-block-id]') ?? el.querySelector('.pill-widget') ?? el).textContent.replace('\u200b', '').trim()
        return `${text}: ${cls.includes('doc-heading') ? `h${depth ?? '?'}` : cls.includes('doc-paragraph') ? 'p' : 'outline'}`
      }),
  )

async function openEssay(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await rowOf(page, ESSAY).locator('.outline-item-bullet').first().dblclick()
  await expect(main(page).locator('.hoist-title')).toHaveText(['Essay'])
}

async function chooseLayout(page: Page, label: 'Outline' | 'Document'): Promise<void> {
  const panel = page.locator('.view-panel-body').first()
  if (!(await panel.isVisible())) await page.locator('.page-view-button').click()
  await panel
    .getByRole('radio', { name: label })
    .or(panel.locator('button', { hasText: label }))
    .first()
    .click()
  await page.waitForFunction(() => !document.documentElement.classList.contains('view-fading'))
}

test('Layout in View… reads a nested outline as a document, kept in the file, and back to the outline', async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await openEssay(page)
    // The outline: rows folded, bullets showing.
    await expect(editorWithText(page, 'Leaf')).toHaveCount(0)
    await expect(rowOf(page, id(1)).locator('.outline-item-toggle')).toBeVisible()

    await chooseLayout(page, 'Document')
    await expect.poll(() => drawerOf(ws, ESSAY)).toContain(':LAYOUT: document')
    // Every row open, a heading by depth for a row with rows, a paragraph
    // for one without, the clone's text and its rows read where it stands.
    await expect
      .poll(() => dress(page))
      .toEqual([
        'Intro: p',
        'Part one: h1',
        'First point: p',
        'Details: h2',
        'Deep: h3',
        'Deeper: h4',
        'Leaf: p',
        'Plan the launch: h1',
        'Book the hall: p',
        'A shared idea: h1',
        'Its own row: p',
      ])
    // No bullet and no indent: the rows' text starts at one edge, the deepest's too.
    await expect(rowOf(page, id(1)).locator('.outline-item-toggle')).toBeHidden()
    const left = async (blockId: string) => (await main(page).locator(`.block-editor-input[data-block-id="${blockId}"]`).boundingBox())?.x ?? -1
    expect(Math.abs((await left(id(7))) - (await left(id(1))))).toBeLessThanOrEqual(0.5)
    // Headings step down in size, to the body's from the fifth.
    const size = (blockId: string) =>
      main(page)
        .locator(`.block-editor-input[data-block-id="${blockId}"]`)
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    const sizes = [await size(id(2)), await size(id(4)), await size(id(5)), await size(id(6)), await size(id(1))]
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeLessThan(sizes[i - 1] ?? 0)
    // The page's view line names it.
    await expect(main(page).locator('.view-chip').first()).toContainText('Document')

    // After a relaunch, as it was.
    const again = await ws.relaunch()
    await openEssay(again)
    await expect.poll(() => dress(again)).toContain('Leaf: p')

    // Back to the outline: the drawer says nothing, the bullets return.
    await chooseLayout(again, 'Outline')
    await expect.poll(() => drawerOf(ws, ESSAY)).not.toContain(':LAYOUT:')
    await expect(rowOf(again, id(1)).locator('.outline-item-toggle')).toBeVisible()
    await expect.poll(() => dress(again)).toContain('Intro: outline')
  } finally {
    await ws.close()
  }
})

test("a paragraph is its row's editor: typing, Enter, Backspace and Tab write the rows, and undo takes them back", async () => {
  const ws = await launchWith(SOURCE.replace(drawer(ESSAY), drawer(ESSAY, ':LAYOUT: document\n')))
  try {
    const { page } = ws
    await openEssay(page)
    await expect.poll(() => dress(page)).toContain('Leaf: p')

    // Typing in a paragraph is the row's own edit, saved, and undone.
    await editorWithText(page, 'First point').click()
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.type(', made plain')
    await expect.poll(() => workspaceText(ws.dir)).toContain('First point, made plain')
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => workspaceText(ws.dir)).not.toContain('made plain')

    // Enter at a paragraph's end makes the next row, a paragraph of its own.
    await editorWithText(page, 'Intro').click()
    await page.keyboard.press('Meta+ArrowRight')
    await page.keyboard.press('Enter')
    await page.keyboard.type('A second paragraph')
    await expect.poll(() => dress(page)).toEqual(expect.arrayContaining(['Intro: p', 'A second paragraph: p']))
    await expect.poll(() => workspaceText(ws.dir)).toContain('**** A second paragraph')

    // Tab moves it under Intro: Intro becomes a heading, it a paragraph under it.
    await page.keyboard.press('Tab')
    await expect.poll(() => dress(page)).toEqual(expect.arrayContaining(['Intro: h1', 'A second paragraph: p']))
    await expect.poll(() => workspaceText(ws.dir)).toContain('***** A second paragraph')
    // Shift+Tab brings it back out, and Intro reads as a paragraph again.
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => dress(page)).toEqual(expect.arrayContaining(['Intro: p', 'A second paragraph: p']))

    // Backspace at its start joins it to the paragraph above, as the outline's merge.
    await page.keyboard.press('Meta+ArrowLeft')
    await page.keyboard.press('Backspace')
    await expect(editorWithText(page, 'IntroA second paragraph')).toBeVisible()
    await expect.poll(() => workspaceText(ws.dir)).toContain('**** IntroA second paragraph')
    // Undo takes the join back.
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => workspaceText(ws.dir)).toContain('**** A second paragraph')
  } finally {
    await ws.close()
  }
})

test("a search node's results read as paragraphs of their own text", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await rowOf(page, RESULTS).locator('.outline-item-bullet').first().dblclick()
    await expect(main(page).locator('.hoist-title')).toHaveText(['Pointed results'])
    // The one result, a paragraph with no bullet; the rows under a result stay closed.
    await expect.poll(() => dress(page)).toEqual(['First point: p'])
    await expect(main(page).locator(`.outline-item-row.doc-paragraph[data-row-block-id="${id(3)}"] .outline-item-toggle`)).toBeHidden()
  } finally {
    await ws.close()
  }
})

for (const theme of ['light', 'dark'] as const) {
  test(`a task's box sits on its heading's line and on its paragraph's, in the ${theme} theme`, async () => {
    const ws = await launchWith(SOURCE.replace(drawer(ESSAY), drawer(ESSAY, ':LAYOUT: document\n')))
    try {
      const { page } = ws
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await openEssay(page)
      await expect.poll(() => dress(page)).toContain('Plan the launch: h1')
      await page.mouse.move(5, 5)
      for (const [blockId, capitals] of [
        [id(8), 'P'],
        [id(9), 'B'],
      ] as const) {
        const row = main(page).locator(`.outline-item-row[data-row-block-id="${blockId}"]`)
        const box = await elementInk(page, row.locator('.task-checkbox'), 1)
        // A capital's ink: the line's reference for a mark beside it.
        const text = await textInk(page, row.locator('.block-editor-input'), capitals)
        expect(Math.abs(centreBelow(box, text)), `${blockId} in ${theme}`).toBeLessThanOrEqual(0.75)
      }
    } finally {
      await ws.close()
    }
  })
}

// Writing mode's dimming and the lines drawn on a row (backlog #2125). The
// guide and the thread to the caret's row (D90) are drawn on the row itself
// where they pass beside its text: a parent's `::before` and `::after`, from
// under its bullet to the row's foot, and the children list's own from there
// on. With the opacity on the row, each part on a dimmed parent kept 35% of
// its ink and the part under it all of it, so every segment of the thread
// started dim under the parent's bullet. Read on the line's column, a pixel up
// from the parent row's foot and a pixel down from the list's top, the two
// match, on the thread and on a grey guide alike, in both themes.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { PAGE } from './line-frames.js'
import { clickAtEnd, editorWithText } from './rows.js'
import { colourDistance, pixelsIn, type Rgb } from './ink.js'
import { drawer } from '../test-support/org-headings.js'

const MODE = '.app-layout[data-writing-mode="on"]'
const id = (n: number) => `wm212500-0000-4000-a000-${String(n).padStart(12, '0')}`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour
${drawer(id(1))}**** Moorings
${drawer(id(2))}*** Workshop
${drawer(id(3))}**** Bench
${drawer(id(4))}`

/** The outline item whose own row reads `text`. */
const item = (page: Page, text: string) =>
  page.locator('.outline-item', { has: page.locator(':scope > .outline-item-row', { has: editorWithText(page, text) }) }).first()

/** The ink the row holding `text` keeps: its text's part's opacity times the row's, wherever the dimming sits. */
async function inkOf(page: Page, text: string): Promise<number> {
  return editorWithText(page, text).evaluate((el) => {
    const part = el.closest('.outline-item-row > *')
    const row = part?.parentElement
    if (!part || !row) throw new Error('no row')
    return Number(getComputedStyle(part).opacity) * Number(getComputedStyle(row).opacity)
  })
}

/** The colour of a parent's line just above its row's foot and just below its children list's top, on the line's column. */
async function lineAcrossFoot(page: Page, parent: string): Promise<[Rgb, Rgb]> {
  const at = await editorWithText(page, parent).evaluate((el) => {
    const row = el.closest('.outline-item-row')
    const list = row?.parentElement?.querySelector(':scope > .outline-item-children')
    if (!row || !list) throw new Error('no parent with children')
    const r = row.getBoundingClientRect()
    const l = list.getBoundingClientRect()
    // The line is 1px wide at 9px, on the row and on the list alike.
    return { x: r.left + 9.5, onRow: r.bottom - 1.5, inList: l.top + 1.5 }
  })
  const px = await pixelsIn(page, { x: at.x - 4, y: at.onRow - 4, width: 8, height: at.inList - at.onRow + 8 })
  return [px.at(at.x, at.onRow), px.at(at.x, at.inList)]
}

for (const theme of ['light', 'dark'] as const) {
  test(`on a dimmed parent, the thread to the caret's row and a grey guide keep one ink from bullet to child, ${theme}`, async () => {
    const ws = await launchWith(SOURCE)
    const { page } = ws
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await gotoSection(page, 'Notebook')
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      // Rows open folded: a click on the bullet opens each parent.
      for (const parent of ['Harbour', 'Workshop']) {
        await item(page, parent).locator('.outline-item-bullet').first().click()
        await expect(item(page, parent).locator('.outline-item-children').first()).toBeVisible()
      }
      const moorings = page.locator(`${PAGE} .block-editor-input`, { hasText: /^Moorings$/ }).first()
      await clickAtEnd(moorings)
      await expect(moorings).toBeFocused()
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type('Start writing mode')
      await expect(page.locator('.palette-item', { hasText: 'Start writing mode' }).first()).toBeVisible()
      await page.keyboard.press('Enter')
      await expect(page.locator(MODE)).toHaveCount(1)
      // Harbour holds the caret's row and Workshop doesn't: both are dimmed.
      await expect.poll(() => inkOf(page, 'Harbour')).toBeCloseTo(0.35, 2)
      expect(await inkOf(page, 'Workshop')).toBeCloseTo(0.35, 2)

      // The thread fades in as it starts drawing: read once it stands apart from
      // the grey guide below it, so the reads are on the lines.
      await expect
        .poll(async () => colourDistance((await lineAcrossFoot(page, 'Harbour'))[1], (await lineAcrossFoot(page, 'Workshop'))[1]))
        .toBeGreaterThan(0.15)
      const [threadOnRow, threadInList] = await lineAcrossFoot(page, 'Harbour')
      const [guideOnRow, guideInList] = await lineAcrossFoot(page, 'Workshop')
      console.log(
        `writing-mode lines ${theme}: thread ${threadOnRow.join(',')} / ${threadInList.join(',')}, guide ${guideOnRow.join(',')} / ${guideInList.join(',')}`,
      )
      // Each keeps one ink across the parent row's foot.
      expect(colourDistance(threadOnRow, threadInList)).toBeLessThan(0.02)
      expect(colourDistance(guideOnRow, guideInList)).toBeLessThan(0.02)
    } finally {
      await ws.close()
    }
  })
}

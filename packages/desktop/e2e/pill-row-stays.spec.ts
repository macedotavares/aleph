// A pill-only row stays put when it is left (the report, 2026-10-10): on
// blur the sole-link wrapper becomes a placement of its node, which the
// main process does by inserting a new placement at the slot. The presence
// rules used to see that as a row leaving and another arriving, so a
// stand-in held the old place while the clone row mounted under it, faded
// in, and was pushed up as the stand-in closed: a jump down and up again.
// The bump after a conversion names the swap now (`lib/row-presence.ts`).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const GASPAR = 'ps000000-0000-4000-a000-000000000001'
const ROW = 'ps000000-0000-4000-a000-000000000002'
const OTHER = 'ps000000-0000-4000-a000-000000000003'

// Gaspar has a row under Later, so the mention made above it becomes a
// placement on blur, a clone; a mention of a node in no other place stays a
// link (docs/plans/exact-clones.md, decision 9).
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Call
${drawer(ROW)}*** Later
${drawer(OTHER)}**** Gaspar
${drawer(GASPAR)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}`

interface Frame { t: number; pill: { top: number; opacity: string; blockId: string } | null; standins: number }

/** On every frame for `ms`: the row that reads "Gaspar", and any leave stand-in. */
function sample(page: Page, ms: number) {
  return page.evaluate((ms) => new Promise<Frame[]>((resolve) => {
    const frames: Frame[] = []
    const start = performance.now()
    const tick = () => {
      const t = performance.now() - start
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const row = [...document.querySelectorAll<HTMLElement>('.outline-item-row')]
        // A clone's row reads its count after the name; the caret's zero-width
        // space after a pill at a row's end is no text (backlog #1564).
        .find((r) => /^Gaspar\d*$/.test(r.textContent.replace(/\u200B/gu, '').trim()))
      const pill = row
        ? {
            top: Math.round(row.getBoundingClientRect().top * 10) / 10,
            opacity: getComputedStyle(inPage(row.parentElement)).opacity,
            blockId: row.dataset['rowBlockId'] ?? '',
          }
        : null
      frames.push({ t: Math.round(t), pill, standins: document.querySelectorAll('.row-leave').length })
      if (t < ms) requestAnimationFrame(tick)
      else resolve(frames)
    }
    requestAnimationFrame(tick)
  }), ms)
}

test('Enter after a fresh pill-only row leaves the pill where it is', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const row = page.locator(`.outline-item-row[data-row-block-id="${ROW}"]`).first()
    await row.locator('.block-editor-input').first().click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    await page.keyboard.type('@Gas', { delay: 30 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Gaspar')
    await page.keyboard.press('Enter')
    await expect(page.locator('.block-editor-input .inline-link')).toHaveText('Gaspar')
    await page.waitForTimeout(400)

    const sampling = sample(page, 700)
    await page.waitForTimeout(50)
    await page.keyboard.press('Enter')
    const frames = await sampling

    // The row was there in every frame, at one place, fully drawn.
    const tops = new Set(frames.map((f) => f.pill?.top ?? -1))
    expect([...tops]).toHaveLength(1)
    expect(frames.every((f) => f.pill?.opacity === '1')).toBe(true)
    // No stand-in was left for it.
    expect(frames.every((f) => f.standins === 0)).toBe(true)
    // And it did become the node's placement: the wrapper went.
    const last = present(present(frames[frames.length - 1]).pill)
    expect(last.blockId).toBe(GASPAR)
    expect(present(present(frames[0]).pill).blockId).not.toBe(GASPAR)
    // The new row sits under it, with the caret.
    await expect(page.locator('.block-editor-input:focus')).toHaveText('')
  } finally {
    await ws.close()
  }
})

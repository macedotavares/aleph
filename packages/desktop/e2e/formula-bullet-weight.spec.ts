// The formula bullet's weight (backlog #1573): its strokes come to the field
// glyphs' 1 px, read from the pixels at the device's scale beside the number
// and date glyphs, in both themes. The first drawing was Fluent's 20 px
// regular scaled to 12, strokes of 0.6 px, which read as sub-pixel beside them.

import { expect, test } from '@playwright/test'
import { present } from '@aleph/shared'
import { gotoSection, launchWith } from './workspace.js'
import { strokeWeight } from './ink.js'
import { drawer, heading } from '../test-support/org-headings.js'

const TOTAL = 'f5000000-0000-4000-a000-000000000004'
const PRICE = 'f5000000-0000-4000-a000-000000000020'
const WHEN = 'f5000000-0000-4000-a000-000000000021'

const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  `*** Total =12.4*2\n${drawer(TOTAL, ':KIND: formula\n')}` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'price', PRICE, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'when', WHEN, ':TYPE: date\n:MULTI: false\n')

test('the formula bullet’s strokes weigh what the field glyphs’ do, in both themes', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    // A folded row's halo is a disc behind the glyph; the strokes are read on the row's own ground.
    await page.addStyleTag({ content: '.outline-item-bullet-halo { display: none !important; }' })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await gotoSection(page, 'Notebook')
      const formula = page.locator(`.app-main .outline-item-row[data-row-block-id="${TOTAL}"] [data-glyph="formula"] svg`).first()
      await expect(formula).toBeVisible()
      await page.mouse.move(2, 2)
      await page.waitForTimeout(500)
      const mine = await strokeWeight(page, formula)
      await gotoSection(page, 'Properties')
      const weights: number[] = []
      for (const glyph of ['field-number', 'field-date']) {
        const svg = page.locator(`.app-main [data-glyph="${glyph}"] svg`).first()
        await expect(svg).toBeVisible()
        weights.push(await strokeWeight(page, svg))
      }
      const fields = weights.reduce((a, b) => a + b, 0) / weights.length
      console.log(`strokes, ${theme}: formula ${mine.toFixed(2)} px, number ${present(weights[0]).toFixed(2)} px, date ${present(weights[1]).toFixed(2)} px`)
      expect(Math.abs(mine - fields), `formula ${mine.toFixed(2)} px against the field glyphs' ${fields.toFixed(2)} px, ${theme}`).toBeLessThanOrEqual(0.15)
    }
  } finally {
    await ws.close()
  }
})

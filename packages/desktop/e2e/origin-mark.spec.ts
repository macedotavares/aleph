// Where a block came from (docs/plans/mcp-and-api.md, F6): a row from
// elsewhere carries a faint mark at its end, its words the tooltip, its
// glyph centred on the row's first line; a row you typed carries none.

import { expect, test } from '@playwright/test'
import { elementInk, textInk } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const APP = 'og000000-0000-4000-a000-000000000001'
const PHONE = 'og000000-0000-4000-a000-000000000002'
const TYPED = 'og000000-0000-4000-a000-000000000003'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** HELLO FROM AN APP
${drawer(APP, ':ORIGIN: mcp Claude\n')}*** Said on the bus
${drawer(PHONE, ':ORIGIN: phone, edited\n')}*** Typed here
${drawer(TYPED)}`

const row = (page: import('playwright').Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()

test('a row from elsewhere carries a faint mark with its words, centred on its first line', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await expect(row(page, APP).locator('.row-origin-mark')).toHaveAttribute('title', 'Written by Claude.')
    await expect(row(page, PHONE).locator('.row-origin-mark')).toHaveAttribute('title', 'Captured on the phone, edited by you.')
    await expect(row(page, TYPED).locator('.row-origin-mark')).toHaveCount(0)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const mark = await elementInk(page, row(page, APP).locator('.row-origin-mark .icon'), 0)
      const capitals = await textInk(page, row(page, APP).locator('.block-editor-input'), 'HELLO')
      const off = (mark.top + mark.bottom) / 2 - (capitals.top + capitals.bottom) / 2
      expect(Math.abs(off), `${theme}: ${JSON.stringify({ mark, capitals })}`).toBeLessThanOrEqual(0.75)
    }
  } finally {
    await ws.close()
  }
})

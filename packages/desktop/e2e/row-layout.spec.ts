// A row's text keeps room beside its tags.
//
// Filed 2026-09-26: a row holding a long link pill and several tags squeezed
// its text into a narrow column, a word or two per line, since the tags keep
// their one-line width. The text now keeps at least half the row, and tags
// that don't fit beside it wrap below, still right-aligned.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-09-25 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const TARGET = 'aa000000-0000-4000-a000-0000000000f1'
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Meeting with [[id:${TARGET}][The Very Long Name Of A Project That Goes On And On]] about the plan  :meeting:project:important:review:
${drawer('aa000000-0000-4000-a000-0000000000f2')}*** A plain row  :meeting:
${drawer('aa000000-0000-4000-a000-0000000000f3')}*** The Very Long Name Of A Project That Goes On And On
${drawer(TARGET)}`

test('a long pill beside several tags keeps half the row, and the tags wrap right-aligned', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    // Tagged rows are filed in the Library too, so here they rest as pills.
    const rowOf = (text: string) => page.locator('.outline-item-row', { hasText: text }).first()
    const long = rowOf('Meeting with')
    await expect(long).toBeVisible()
    const rowBox = (await long.boundingBox())!
    const cellBox = (await long.locator('.block-title-cell').boundingBox())!
    expect(cellBox.width).toBeGreaterThanOrEqual(rowBox.width / 2 - 1)
    // Wrapped tags end where a one-line row's tags end.
    const wrapped = (await long.locator('.block-tags').boundingBox())!
    const plain = (await rowOf('A plain row').locator('.block-tags').boundingBox())!
    expect(Math.abs(wrapped.x + wrapped.width - (plain.x + plain.width))).toBeLessThanOrEqual(1)
  } finally {
    await ws.close()
  }
})

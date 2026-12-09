// A pick in a field's value cell keeps the caret in that cell. The value's
// block changes at the pick (the draft's for the node picked), its editor
// goes and a pill comes, and focus has to come back to the same row: right
// of the new pill, so Enter adds the next value after it. The focus keeper
// remembered rows by placement, which a value row has none of, and put the
// caret at the end of the row above instead (TASKS.md, CRITICAL, 2026-10-09).

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const { heading } = madeAt(STAMP)
const KICK = 'pk000000-0000-4000-a000-000000000001'
const ANA = 'pk000000-0000-4000-a000-000000000002'
const BRUNO = 'pk000000-0000-4000-a000-000000000003'
const CARLA = 'pk000000-0000-4000-a000-000000000004'
const PART = 'pk000000-0000-4000-a000-000000000010'

const SEED =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  heading(3, 'Kick-Off  :reuniao:', KICK, `:participantes: [[id:${ANA}][Ana Alves]]\n:participantes: [[id:${BRUNO}][Bruno Braga]]\n`) +
  heading(4, 'agenda point', 'pk000000-0000-4000-a000-000000000020') +
  heading(3, 'after the meeting', 'pk000000-0000-4000-a000-000000000021') +
  // A value draws as a pill with the diamond only when its node has another
  // place (docs/plans/exact-clones.md, 2026-11-19): a node whose one place is
  // the field is the node, drawn as its text. Each node gets a second place,
  // a link alone on a row.
  `*** [[id:${ANA}][Ana Alves]]\n*** [[id:${BRUNO}][Bruno Braga]]\n*** [[id:${CARLA}][Carla Costa]]\n` +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  heading(3, 'Ana Alves  :colega:', ANA) +
  heading(3, 'Bruno Braga  :colega:', BRUNO) +
  heading(3, 'Carla Costa  :colega:', CARLA) +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'reuniao', 'pk000000-0000-4000-a000-000000000030') +
  heading(4, 'Fields', 'pk000000-0000-4000-a000-000000000031', ':KIND: fields\n') +
  `***** [[ref:${PART}][participantes]]\n` +
  heading(3, 'colega', 'pk000000-0000-4000-a000-000000000032') +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'participantes', PART, ':TYPE: free\n:MULTI: true\n:VALUES: nodes\n') +
  heading(4, 'Nodes tagged colega', 'pk000000-0000-4000-a000-000000000011', ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"tag","op":"has-any","tags":["colega"]}]}}\n')

function values(page: Page) {
  return page
    .locator('.property-table-row')
    .filter({ has: page.locator('.property-table-key .clone-pill', { hasText: /^participantes$/ }) })
    .first()
    .locator('.property-field-values .outline-item-row[data-property-value-id]')
}

/** The row with focus: its index among the field's values, or -1. */
function focusedValueIndex(page: Page) {
  return page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const row = document.activeElement?.closest<HTMLElement>('.outline-item-row[data-property-value-id]') ?? null
    if (row === null) return -1
    return Array.from(inPage(inPage(row.parentElement).parentElement).querySelectorAll('.outline-item-row[data-property-value-id]')).indexOf(row)
  })
}

test('a pick keeps the caret in its cell, right of the new pill, and Enter adds the next value', async () => {
  const ws = await launchWith(SEED)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Under Home a row starts closed; its properties table shows once open.
    await page
      .locator('.outline-item-row')
      .filter({ has: page.locator('.block-editor-input', { hasText: /^Kick-Off$/ }) })
      .first()
      .locator('.outline-item-bullet')
      .first()
      .click()
    await expect(values(page)).toHaveCount(2)

    // Enter right of the last pill starts a third value.
    await values(page).last().locator('.clone-pill').click()
    await page.keyboard.press('ArrowRight')
    await expect(values(page).last().locator('.pill-widget')).toHaveAttribute('data-slot', 'caretRight')
    await page.keyboard.press('Enter')
    await expect(values(page)).toHaveCount(3)
    await expect.poll(() => focusedValueIndex(page)).toBe(2)

    // The pick swaps the draft for Carla's node: the caret stays in that
    // cell, right of her pill.
    await page.keyboard.type('Car')
    await expect(page.locator('.mention-autocomplete .mention-autocomplete-item')).toHaveText(['Carla Costa'])
    await page.keyboard.press('Enter')
    await expect(values(page).nth(2).locator('.clone-pill')).toHaveText('Carla Costa')
    await expect(values(page).nth(2).locator('.pill-widget')).toHaveAttribute('data-slot', 'caretRight')
    await expect.poll(() => focusedValueIndex(page)).toBe(2)

    // Enter now adds the fourth value after her, in the caret's cell.
    await page.keyboard.press('Enter')
    await expect(values(page)).toHaveCount(4)
    await expect(values(page).nth(2).locator('.clone-pill')).toHaveText('Carla Costa')
    await expect.poll(() => focusedValueIndex(page)).toBe(3)
  } finally {
    await ws.close()
  }
})

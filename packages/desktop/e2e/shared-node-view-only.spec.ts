// A node someone can only view (docs/plans/network-1-people.md, step 1d; backlog #2198, #2212), end
// to end in two copies of the app: Ana shares "Trip plan" with Bea, changes what Bea can do in the
// Share window, and changes it back. Bea reads what Ana types all along; while she can only view, no
// row or title takes a change, no key rings, and her page offers no row to add. A tag, a checkbox and a note don't travel before
// step 1c: `src/components/viewed-parts.test.tsx` holds how they read. Every name is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { NARROW, buttonOf, countOf, dialogOf, firstShare, give, group, member, squeezedRows, widen, withStand } from './network-support.js'
import {
  ANA,
  ANA_TREE,
  BEA,
  BEA_TREE,
  FERRY,
  MAIN,
  SHARED_ROWS,
  bound,
  closeShare,
  makeIdentity,
  rowEditor,
  rowText,
  selected,
  setTheme,
  showTrip,
  tripRow,
  typeAt,
} from './shared-node-support.js'
import { centreBelow, textInk } from './ink.js'
import { lineEndKey } from './line-keys.js'
import { gotoSection } from './workspace.js'

const SHOTS = process.env['SHOTS']

/** Counts the rows and titles of the page that ring their bell from now on (`data-bell`); the way to read it. */
async function countBells(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const counted = window as Window & { __bells?: number }
    counted.__bells = 0
    new MutationObserver((changes) => {
      for (const { target } of changes) if (target instanceof HTMLElement && target.hasAttribute('data-bell')) counted.__bells = (counted.__bells ?? 0) + 1
    }).observe(document.body, { attributes: true, attributeFilter: ['data-bell'], subtree: true })
  })
  return () => page.evaluate(() => (window as Window & { __bells?: number }).__bells ?? -1)
}

test('what Ana gives Bea holds in Bea’s window: she reads, selects and copies, changes nothing, and writes again once she may', async () => {
  test.setTimeout(300_000)
  await withStand(async ({ open }) => {
    const { page: a } = await open(ANA_TREE)
    const beas = await open(BEA_TREE)
    const { page: b } = beas
    await makeIdentity(a)
    await makeIdentity(b)
    await gotoSection(b, 'Notebook')
    await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA, 'bea')
    await closeShare(b)
    await showTrip(a)
    await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
    // Ana's own line is there before anyone else's (#2187).
    await expect(member(a, ANA)).toContainText('Owner')
    const field = dialogOf(a).getByLabel('Share with', { exact: true })
    await field.fill('@bea')
    await expect(dialogOf(a).locator('.share-offer')).toContainText(BEA)
    await field.press('Enter')
    await expect(member(a, BEA)).toContainText('Not shared yet')
    await buttonOf(a, 'Share').click()
    await expect(a.getByText(`Shared with ${BEA}`)).toBeVisible({ timeout: 15_000 })
    // Her Aleph reads her inbox as Network opens, and every 30 seconds while it shows.
    await gotoSection(b, 'Network')
    await expect(countOf(b)).toHaveText('1', { timeout: 60_000 })
    await group(b, 'Requests').getByRole('button', { name: 'Accept', exact: true }).click()
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 30_000 })
    await bound(b)

    // While she can edit, the node's page offers a row to add (SN2 step 4).
    const rows = b.locator(`${MAIN} .outline-item-row:not(.outline-item-add-row)`)
    const shown = await rows.count()
    const addRow = b.locator(`${MAIN} .outline-item-add-row`)
    await expect(addRow).toHaveCount(1)

    // Taken away while she types: her caret goes, one line says why, and nothing she types after lands.
    await typeAt(b, FERRY, 'Book the ferry'.length, ' on Friday')
    await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry on Friday')
    await give(a, 'Can view')
    await expect(b.getByText(`${ANA} changed what you can do here. You can view this node now, not edit it.`)).toBeVisible({ timeout: 15_000 })
    await expect(b.locator('.shared-page-line')).toContainText(`${ANA} · can view`)
    for (const id of SHARED_ROWS) await expect(rowEditor(b, id)).toHaveAttribute('contenteditable', 'false')
    await expect(b.locator(`${MAIN} .drawn-caret:visible`)).toHaveCount(0)
    await expect(addRow).toHaveCount(0)
    const bells = await countBells(b)
    await b.keyboard.type('x')
    expect(await rowText(b, FERRY)).toBe('Book the ferry on Friday')
    // With nothing focused, a key starts a row on any other page.
    expect(await rows.count()).toBe(shown)

    // A press puts no caret in a row or the title, and a key rings nothing.
    for (const text of [rowEditor(b, FERRY), b.locator(`${MAIN} .hoist-title`)]) {
      await text.click()
      expect(await b.evaluate(() => document.activeElement?.closest('[contenteditable="true"]') ?? null)).toBeNull()
      await b.keyboard.type('x')
      await b.keyboard.press('Enter')
    }
    expect(await rowText(b, FERRY)).toBe('Book the ferry on Friday')
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])

    // Her words are selected by a drag, as an editor's are, and never start a selection of rows.
    const words = await rowEditor(b, FERRY).boundingBox()
    if (words === null) throw new Error('the row has no box')
    await b.mouse.move(words.x + 1, words.y + words.height / 2)
    await b.mouse.down()
    await b.mouse.move(words.x + words.width - 1, words.y + words.height / 2, { steps: 5 })
    await b.mouse.up()
    expect(await selected(b)).toContain('Book the ferry')
    await expect(b.locator('.outline-item-row.is-selected, .marquee-rect')).toHaveCount(0)

    // Nothing on the page adds to the node, and nothing rang all along.
    await expect(b.getByText('Add property')).toHaveCount(0)
    await expect(b.locator(`${MAIN} .hoist-title-wrapper`).getByRole('button', { name: /^(View|Add icon|Add cover)$/ })).toHaveCount(0)
    expect(await bells()).toBe(0)

    // Bea reads what Ana types all the same.
    await typeAt(a, FERRY, 'Book the ferry on Friday'.length, ', early')
    await expect.poll(() => rowText(b, FERRY)).toBe('Book the ferry on Friday, early')

    // With me says what she may do once, by the chip on the node's own row, and so does her outline; its rows carry none (#2199).
    const chips = b.locator(`${MAIN} .shared-view-chip`)
    await expect(chips).toHaveCount(0)
    await gotoSection(b, 'Network')
    const listed = group(b, 'With me')
    await expect(listed).toContainText(ANA)
    await expect(chips).toHaveText(['Can view'])
    expect((await listed.innerText()).match(/can view/gi)).toHaveLength(1)
    for (const theme of ['light', 'dark']) {
      await setTheme(b, theme)
      await b.mouse.move(2, 2)
      // Against the title's capital, which has no descender: the chip's letters, and its box.
      const capital = await textInk(b, listed.locator('.block-editor-input').first(), 'T')
      const letter = await textInk(b, chips.first(), 'C')
      const box = await chips.first().boundingBox()
      if (box === null) throw new Error('the chip has no box')
      expect(Math.abs(centreBelow(letter, capital)), `the chip's letters stand level with the title, ${theme}`).toBeLessThanOrEqual(0.75)
      const level = Math.abs(box.y + box.height / 2 - (capital.top + capital.bottom) / 2)
      expect(level, `and so does the chip, ${theme}`).toBeLessThanOrEqual(0.75)
      if (SHOTS !== undefined) await b.screenshot({ path: `${SHOTS}/can-view-${theme}.png` })
    }
    for (const width of [NARROW, 1280]) {
      await widen(beas, width)
      await expect.poll(() => squeezedRows(b), { message: `${String(width)} px wide` }).toEqual([])
    }
    await listed.locator('.outline-item-bullet').first().dblclick()
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])

    // Given back, her rows take her words again, with no window opened anew.
    await give(a, 'Can edit')
    await bound(b)
    await expect(chips).toHaveCount(0)
    await typeAt(b, FERRY, 0, 'Now: ')
    await expect.poll(() => rowText(a, FERRY)).toBe('Now: Book the ferry on Friday, early')
    // Enter at the row's end makes a row Ana sees, and nothing rang all along (SN2 step 4).
    await b.keyboard.press(lineEndKey)
    await b.keyboard.press('Enter')
    await b.keyboard.type('Pack a torch')
    await expect(a.locator(`${MAIN} .block-editor-input`, { hasText: 'Pack a torch' })).toHaveCount(1, { timeout: 15_000 })
    await expect(addRow).toHaveCount(1)
    expect(await bells()).toBe(0)
  })
})

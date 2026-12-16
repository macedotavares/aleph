// A row holding a formula in its sentence, placed twice (backlog #1644), in
// the packaged app. Each place is a clone drawn as a pill with the diamond,
// and each reads the value at rest, as a row with one place does: the
// formula's chip closed, its references' chips hidden. A row linking the
// sentence reads the same words. A double press edits the clone's text, and
// away from it the pill reads the value again. A value that changes changes
// in both places with no reload. The value's digits stand on the line of the
// words beside them within 0.75 px, from the pixels, in both themes.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { elementInk, textInk, type Ink } from './ink.js'
import { heading } from '../test-support/org-headings.js'

const id = (n: number) => `f6440000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const ROOT = '00000000-0000-0000-0000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const ORDER = id(1)
const LINE = id(2)
const ELSEWHERE = id(3)
const LINKER = id(4)
const BLANK = id(5)
const ORDER_TAG = id(20)
const PRICE = id(30)
const QUANTITY = id(31)

const BODY = `PARENT[@[[id:${PRICE}][unit_price]]]*PARENT[@[[id:${QUANTITY}][quantity]]]`
const LABEL = `the price of 4 is {=${BODY}}`
const SHOWN = 'the price of 4 is 36'

/** Invented rows: an order with a sentence reading its own fields through PARENT, a second place of the sentence, a row linking it, a row to press. */
const TREE =
  heading(1, 'Root', ROOT) +
  heading(2, 'Home', HOME) +
  heading(3, 'Order 4  :order:', ORDER, ':unit_price: 12\n:quantity: 3\n') +
  heading(4, LABEL, LINE) +
  heading(3, 'Elsewhere', ELSEWHERE) +
  `**** [[id:${LINE}][${LABEL}]]\n` +
  heading(3, `see [[id:${LINE}][${LABEL}]] here`, LINKER) +
  heading(3, 'a place to press', BLANK) +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'order', ORDER_TAG) +
  heading(4, 'Fields', id(40), ':KIND: fields\n') +
  `***** [[ref:${PRICE}][unit_price]]\n***** [[ref:${QUANTITY}][quantity]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'unit_price', PRICE, ':TYPE: number\n:MULTI: false\n') +
  heading(3, 'quantity', QUANTITY, ':TYPE: number\n:MULTI: false\n')

const THEMES = ['light', 'dark'] as const

/** The sentence's row at its place under `parent`. */
const placeOf = (page: Page, parent: string) =>
  page.locator(`.app-main .outline-item-row[data-row-block-id="${LINE}"][data-parent-block-id="${parent}"]`).first()
const row = (page: Page, block: string) => page.locator(`.app-main .outline-item-row[data-row-block-id="${block}"]`).first()
const chipIn = (place: Locator) => place.locator('.inline-formula').first()
/** What a place shows, as a person reads it: its text with each closed chip's value in its place, spaces plain. */
const shownIn = (place: Locator) =>
  place.locator('.block-title-cell').evaluate((cell) => {
    const copy = cell.cloneNode(true) as HTMLElement
    for (const chip of copy.querySelectorAll<HTMLElement>('.inline-formula:not(.is-open)')) {
      const value = chip.getAttribute('data-formula-value')
      if (value !== null) chip.replaceWith(value)
    }
    return copy.textContent.replace(/[\s\u{200B}]+/gu, ' ').trim()
  })
const centre = (ink: Ink) => (ink.top + ink.bottom) / 2

async function unfold(page: Page, block: string): Promise<void> {
  const folded = row(page, block).locator('.outline-item-bullet[data-collapsed]')
  if ((await folded.count()) > 0) await folded.first().click()
  await expect(folded).toHaveCount(0)
}

async function withTree(fn: (page: Page, ws: Workspace) => Promise<void>, checkChanges = true) {
  const ws = await launchWith(TREE, { checkChanges })
  try {
    await gotoSection(ws.page, 'Notebook')
    await unfold(ws.page, ORDER)
    await unfold(ws.page, ELSEWHERE)
    await fn(ws.page, ws)
  } finally {
    await ws.close()
  }
}

test('both places of the sentence read its value at rest, as the row linking it does', async () => {
  await withTree(async (page) => {
    for (const parent of [ORDER, ELSEWHERE]) {
      const place = placeOf(page, parent)
      await expect(place.locator('.outline-item-bullet[data-glyph="diamond"]')).toHaveCount(1)
      await expect.poll(() => shownIn(place)).toBe(SHOWN)
      await expect(chipIn(place)).not.toHaveClass(/is-open/u)
      // The references' chips are the formula's text: hidden while it is closed.
      await expect(place.locator('.formula-field').first()).toBeHidden()
    }
    const pill = row(page, LINKER).locator(`.inline-link[data-link-id="${LINE}"]`).first()
    await expect.poll(() => pill.evaluate((el) => (el.getAttribute('data-shown') ?? '').replace(/\s/gu, ' '))).toBe(SHOWN)
  })
})

test('a double press edits the clone’s text, and away from it the pill reads the value again; the file keeps the formula', async () => {
  await withTree(async (page, ws) => {
    const place = placeOf(page, ELSEWHERE)
    await expect.poll(() => shownIn(place)).toBe(SHOWN)
    await place.locator('.clone-pill').dblclick()
    await expect(place.locator('.block-editor-input')).toBeFocused()
    await row(page, BLANK).locator('.block-editor-input').click()
    await expect(place.locator('.clone-pill')).toBeVisible()
    await expect.poll(() => shownIn(place)).toBe(SHOWN)
    await expect.poll(() => shownIn(placeOf(page, ORDER))).toBe(SHOWN)
    expect(workspaceText(ws.dir)).toContain(`${LABEL}\n:PROPERTIES:\n:ID: ${LINE}\n`)
    expect(workspaceText(ws.dir)).not.toContain('of 4 is 36')
  })
})

test('a quantity typed again changes the value in both places with no reload', async () => {
  await withTree(async (page) => {
    await expect.poll(() => shownIn(placeOf(page, ELSEWHERE))).toBe(SHOWN)
    const quantity = page.locator(`.app-main .property-field-values[data-field-property-id="${QUANTITY}"] .block-editor-input`).first()
    await quantity.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('5')
    await row(page, BLANK).locator('.block-editor-input').click()
    for (const parent of [ORDER, ELSEWHERE]) await expect.poll(() => shownIn(placeOf(page, parent)), { timeout: 10_000 }).toBe('the price of 4 is 60')
  }, false)
})

test('the clone’s value stands on the line of the words beside it within 0.75 px, in both themes', async () => {
  await withTree(async (page) => {
    const place = placeOf(page, ELSEWHERE)
    await expect.poll(() => shownIn(place)).toBe(SHOWN)
    for (const theme of THEMES) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await page.waitForTimeout(500)
      // The dotted line under the value is no glyph: left out while the digits' ink is read.
      await page.evaluate(() => {
        const style = document.createElement('style')
        style.dataset['probe'] = ''
        style.textContent = '.inline-formula::after { text-decoration-line: none !important }'
        document.head.appendChild(style)
      })
      const value = await elementInk(page, chipIn(place), 0)
      const words = await textInk(page, place.locator('.clone-pill'), '4')
      await page.evaluate(() => document.querySelector('style[data-probe]')?.remove())
      const dy = centre(value) - centre(words)
      console.log(`the clone's value against its words' digit, ${theme}: ${dy.toFixed(2)} px`)
      expect(Math.abs(dy), `${theme}: ${dy.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
    }
  })
})

// The tag wave (design-system D41): adding a tag sweeps a band of the tag's
// colour over the row's text once, left to right, and a wrapped block takes
// it as one block. Read through a MutationObserver installed before the add,
// since the wave only lasts well under a second.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-04 Sun 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
const LONG =
  'A long note about the trip to the north in May: the train from Lisbon, two nights in Porto, ' +
  'a day on the Douro, and back through Coimbra to see the old university and the library'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Plans for May
${drawer('aa000000-0000-4000-a000-000000000a01')}*** ${LONG}
${drawer('aa000000-0000-4000-a000-000000000a02')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** trip
${drawer('aa000000-0000-4000-a000-000000000a10', ':COLOR: green\n')}`

const editorOf = (page: Page, text: string) =>
  page.locator('.block-editor-input', { hasText: new RegExp(`^${text}`) }).first()

async function caretAtEnd(page: Page, text: string) {
  await editorOf(page, text).click()
  await page.evaluate(() => {
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

/** Records every wave that starts from now on: the element's text, the
 *  tint, the gradient's width, the text box's width and the line count. */
async function watchWaves(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { waves: unknown[] }
    w.waves = []
    new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement
        if (r.attributeName !== 'data-tag-wave' || !el.hasAttribute('data-tag-wave')) continue
        const range = document.createRange()
        range.selectNodeContents(el)
        const style = getComputedStyle(el)
        w.waves.push({
          text: (el.textContent ?? '').slice(0, 20),
          tint: el.style.getPropertyValue('--wave-tint'),
          gradientWidth: parseFloat(el.style.getPropertyValue('--wave-width')),
          textWidth: range.getBoundingClientRect().width,
          lines: range.getClientRects().length,
          clip: style.backgroundClip,
        })
      }
    }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-tag-wave'] })
  })
}

type Wave = { text: string; tint: string; gradientWidth: number; textWidth: number; lines: number; clip: string }
const waves = (page: Page) =>
  page.evaluate(() => (window as unknown as { waves: Wave[] }).waves)

test('adding a tag sweeps its colour over the text once, a wrapped block as one', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await watchWaves(page)

    // An existing tag, with its colour: the wave runs in it, and ends.
    await caretAtEnd(page, 'Plans for May')
    await page.keyboard.type(' #tri')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('trip')
    await page.keyboard.press('Enter')
    await expect.poll(() => waves(page)).toHaveLength(1)
    const [first] = await waves(page)
    expect(first).toMatchObject({ text: 'Plans for May', tint: 'var(--tag-green)', clip: 'text' })
    expect(first!.gradientWidth).toBeCloseTo(first!.textWidth * 3, 0)
    await expect(editorOf(page, 'Plans for May')).not.toHaveAttribute('data-tag-wave', /.*/, { timeout: 2000 })

    // A tag this add creates: the wave waits for its colour, so it never
    // sweeps in the accent when a colour is coming.
    await caretAtEnd(page, 'Plans for May')
    await page.keyboard.type(' #fresh')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('fresh')
    await page.keyboard.press('Enter')
    await expect.poll(() => waves(page)).toHaveLength(2)
    expect((await waves(page))[1]!.tint).toMatch(/^var\(--tag-[a-z]+\)$/)

    // A block that wraps: one gradient across the whole text box, so every
    // line takes the band at the same moment.
    await caretAtEnd(page, 'A long note')
    await page.keyboard.type(' #tri')
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('trip')
    await page.keyboard.press('Enter')
    await expect.poll(() => waves(page)).toHaveLength(3)
    const long = (await waves(page))[2]!
    expect(long.lines).toBeGreaterThan(1)
    expect(long.gradientWidth).toBeCloseTo(long.textWidth * 3, 0)
  } finally {
    await ws.close()
  }
})

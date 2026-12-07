// A `#` typed inside a word opens the tag menu too (the answer,
// 2026-10-08): `C#` opens it until the space closes it; a `#` before a
// digit (`issue#42`), in a URL or in a path stays text. With nothing typed
// after the `#` (the answer, 2026-11-22): at a word start the menu
// highlights its first tag and Enter takes it; inside a word ("C#") it
// highlights none until ↓, so Enter is the row's Enter.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

const items = (page: import('playwright').Page) => page.locator('.mention-autocomplete-item')

test('a # inside a word opens the tag menu, and Enter on an empty query is the row\'s', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-add-row').first().click()
    const editor = page.locator('.outline-item-row .block-editor-input:focus')
    await expect(editor).toHaveCount(1)

    // "C#": the menu opens on the empty query, with no tag highlighted.
    await page.keyboard.type('C#')
    await expect(items(page).first()).toBeVisible()
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(0)
    // Enter tags nothing: it is the row's Enter. "C#" stays, a new row takes the caret.
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    const first = page.locator('.outline-item-row', { hasText: 'C#' }).first()
    await expect(first.locator('.block-editor-input')).toHaveText('C#')
    await expect(first.locator('.block-tag')).toHaveCount(0)
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveText('')
    await expect(items(page)).toHaveCount(0)

    // A # before a digit, in a URL and in a path: text, no menu.
    for (const text of ['issue#4', ' https://x.com/a#b', ' docs/plans/x.md#anchor']) {
      await page.keyboard.type(text)
      await page.waitForTimeout(200)
      await expect(items(page)).toHaveCount(0)
      await expect(page.locator('.mention-autocomplete-create')).toHaveCount(0)
    }

    // "C#ta": the menu opens inside the word; the space closes it.
    await page.keyboard.type(' C#ta')
    await expect(items(page).filter({ hasText: /^task$/ })).toHaveCount(1)
    await page.keyboard.type(' ')
    await page.waitForTimeout(200)
    await expect(items(page)).toHaveCount(0)

    // Opened again inside a word, Enter on a match tags the row.
    await page.keyboard.type('C#ta')
    await expect(items(page).filter({ hasText: /^task$/ })).toHaveCount(1)
    await page.keyboard.press('Enter')
    const row = page.locator('.outline-item-row', { hasText: 'issue#4' }).first()
    await expect(row.locator('.block-tag', { hasText: 'task' })).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('with nothing typed after the #, Enter takes the highlighted tag at a word start, and inside a word after ↓', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.outline-item-add-row').first().click()
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveCount(1)

    // At a word start: the first tag is highlighted, and Enter tags the row with it; the # goes.
    await page.keyboard.type('Tagging a row #')
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(1)
    const picked = (await page.locator('.mention-autocomplete-item--selected').innerText()).trim()
    await page.keyboard.press('Enter')
    const first = page.locator('.outline-item-row', { hasText: 'Tagging a row' }).first()
    await expect(first.locator('.block-tag', { hasText: picked })).toHaveCount(1)
    await expect(first.locator('.block-editor-input')).not.toContainText('#')
    await expect(items(page)).toHaveCount(0)

    // Inside a word: ↓ highlights the first tag, and Enter then takes it.
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await expect(page.locator('.outline-item-row .block-editor-input:focus')).toHaveText('')
    await page.keyboard.type('Another row#')
    await expect(items(page).first()).toBeVisible()
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(0)
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(1)
    await page.keyboard.press('Enter')
    const second = page.locator('.outline-item-row', { hasText: 'Another row' }).first()
    await expect(second.locator('.block-tag')).toHaveCount(1)
    await expect(second.locator('.block-editor-input')).not.toContainText('#')
  } finally {
    await ws.close()
  }
})

// A row that is one web link takes a tag from a # typed beside its link
// (the Inbox, 2026-11-22): after it, before it, and with the link selected,
// Enter tags the row, the link stays, and no # is left in the text. Before
// the Enter rule above, an empty # before the link split the row and one
// after a selected link stayed as text.
const STAMP = '[2026-10-14 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const LINK_ROWS = ONE_PROPERTY_ONE_TAG + `** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** alpha first text row
${drawer('wl000000-0000-4000-a000-000000000010')}*** [[https://example.com/one][Link one]]
${drawer('wl000000-0000-4000-a000-000000000011')}*** beta second text row
${drawer('wl000000-0000-4000-a000-000000000012')}*** [[https://example.com/two][Link two]]
${drawer('wl000000-0000-4000-a000-000000000013')}*** gamma third text row
${drawer('wl000000-0000-4000-a000-000000000014')}*** [[https://example.com/three][Link three]]
${drawer('wl000000-0000-4000-a000-000000000015')}`

test('a row that is one web link takes a tag from #: after the link, before it, and with it selected', async () => {
  const ws = await launchWith(LINK_ROWS)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    const caretIn = (first: string, at: 'start' | 'end') => page.evaluate(({ first, at }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => inPage(e.textContent).startsWith(first)))
      el.focus()
      const t = el.firstChild as Text
      inPage(getSelection()).collapse(t, at === 'start' ? 0 : t.length)
    }, { first, at })
    const linkRow = (label: string) => page.locator('.outline-item-row', { has: page.locator('.web-link', { hasText: label }) }).first()
    const tagged = async (label: string) => {
      await expect(linkRow(label).locator('.block-tag', { hasText: 'task' })).toHaveCount(1)
      await expect(linkRow(label).locator('.block-editor-input')).not.toContainText('#')
      await expect(linkRow(label).locator('.web-link')).toHaveCount(1)
    }

    // After the link, nothing typed: Enter takes the highlighted tag.
    await page.locator('.block-editor-input', { hasText: /^alpha/ }).click()
    await caretIn('alpha', 'end')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('#')
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await tagged('Link one')

    // Before the link, a name typed: Enter takes it, and the row stays one row.
    await page.locator('.block-editor-input', { hasText: /^gamma/ }).click()
    await caretIn('gamma', 'start')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.type('#ta')
    await expect(page.locator('.mention-autocomplete-item', { hasText: /^task$/ })).toHaveCount(1)
    await page.keyboard.press('Enter')
    await tagged('Link two')
    await expect(page.locator('.outline-item-row', { hasText: 'Link two' })).toHaveCount(1)

    // The link selected, nothing typed: Enter takes the highlighted tag.
    await page.locator('.web-link', { hasText: 'Link three' }).click()
    await page.keyboard.type('#')
    await expect(page.locator('.mention-autocomplete-item--selected')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await tagged('Link three')
  } finally {
    await ws.close()
  }
})

// A tag taken from the right of a row's web link leaves the caret drawn there
// (the Inbox, 2026-11-22: it showed at the row's start, and → seemed stuck,
// since the caret was at the end already, in an empty text node the browser
// draws at the line's start).
test('a tag taken right of a web link leaves the caret drawn right of the link', async () => {
  const ws = await launchWith(LINK_ROWS)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await page.locator('.block-editor-input', { hasText: /^alpha/ }).click()
    await page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => inPage(e.textContent).startsWith('alpha')))
      el.focus()
      const t = el.firstChild as Text
      inPage(getSelection()).collapse(t, t.length)
    })
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('#ta')
    await expect(page.locator('.mention-autocomplete-item', { hasText: /^task$/ })).toHaveCount(1)
    await page.keyboard.press('Enter')
    const row = page.locator('.outline-item-row', { has: page.locator('.web-link', { hasText: 'Link one' }) }).first()
    await expect(row.locator('.block-tag', { hasText: 'task' })).toHaveCount(1)
    // Where Aleph's drawn caret stands against the link: right of it, or left.
    const side = () => page.evaluate(() => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const caret = inPage(document.querySelector<HTMLElement>('.drawn-caret')).getBoundingClientRect()
      const link = inPage((document.activeElement as HTMLElement).querySelector('.web-link')).getBoundingClientRect()
      if (caret.height === 0) return 'hidden'
      const x = caret.x + caret.width / 2
      return x >= link.right - 2 ? 'right' : x <= link.left + 2 ? 'left' : 'inside'
    })
    await expect.poll(side).toBe('right')
    // The tag taken off by its cross: the caret stays right of the link.
    const chip = row.locator('.block-tag', { hasText: 'task' })
    await chip.hover()
    await chip.locator('.block-tag-remove').click()
    await expect(row.locator('.block-tag')).toHaveCount(0)
    await expect.poll(side).toBe('right')
    // ← selects the link, ← again stands left of it, → → right again.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect.poll(side).toBe('left')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect.poll(side).toBe('right')
  } finally {
    await ws.close()
  }
})

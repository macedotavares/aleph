// The small ghost buttons sit on the ink of what they stand beside, within
// 0.75px, from the pixels, in both themes (docs/plans/frontend-pass.md,
// part 4b; the alignment rule of docs/testing.md). Each is a `<Button
// size="small">` now, 20px, where it was 18 to 24px with a look of its own:
// a clause row's remove, a tab's close, the code block's copy, the date
// picker's month steps and the sidebar's "Go to Today". Each is read against
// its row's own furniture: a capital of the text beside it, or the field box
// it stands by.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { inkIn, textInk } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'

const THEMES = ['light', 'dark'] as const
const SEARCH = 'aa000000-0000-4000-a000-000800000099'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** First row
${drawer('00000000-0000-0000-0000-0000000000c1')}***
${drawer('00000000-0000-0000-0000-0000000000c2', ':KIND: code\n')}#+begin_src python
def greet(name):
    return name
#+end_src
** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Shelf
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[]}}\n')}`

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
  await page.waitForTimeout(500)
}

const centre = (ink: { top: number; bottom: number }) => (ink.top + ink.bottom) / 2

/** The ink of a button's glyph. */
async function glyphInk(page: Page, button: Locator) {
  const b = present(await button.locator('svg').first().boundingBox())
  const ink = await inkIn(page, { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 })
  if (ink === null) throw new Error('the glyph draws nothing')
  return ink
}

/** The first capital or digit of `el`'s text. */
async function firstCapital(el: Locator): Promise<string> {
  return (/[A-Z0-9]/.exec(await el.innerText()) ?? ['H'])[0]
}

test('the small buttons stand on the centre of their neighbour, both themes', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    // The code block's copy beside the language's capital.
    await gotoSection(page, 'Notebook')
    const code = page.locator('.block-editor-input[data-code]').first()
    await code.waitFor()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await code.hover()
      await page.waitForTimeout(450)
      const tools = page.locator('.code-block-tools').first()
      const copy = tools.locator('.code-block-copy')
      expect(present(await copy.boundingBox()).height, `copy's height, ${theme}`).toBeCloseTo(20, 0)
      const language = await textInk(page, tools.locator('.code-block-language'), 'P')
      const dy = centre(await glyphInk(page, copy)) - centre(language)
      console.log(`the copy glyph against the language's capital, ${theme}: ${dy.toFixed(2)}px`)
      expect(Math.abs(dy), `the copy glyph against the language's capital, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
    }

    // A tab's close beside its title's capital.
    await page.locator('.block-editor-input', { hasText: /^First row$/ }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
    const tab = page.locator('.titlebar-tab').first()
    await tab.waitFor()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await tab.hover()
      await page.waitForTimeout(450)
      const title = tab.locator('.titlebar-tab-title')
      const cap = await firstCapital(title)
      const dy = centre(await glyphInk(page, tab.locator('.titlebar-tab-close'))) - centre(await textInk(page, title, cap))
      console.log(`the tab's × against its title's "${cap}", ${theme}: ${dy.toFixed(2)}px`)
      expect(Math.abs(dy), `the tab's × against its title's "${cap}", ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
    }

    // The close button's inset is one measure: above, below and to the right.
    {
      const box = present(await tab.boundingBox())
      const close = present(await tab.locator('.titlebar-tab-close').boundingBox())
      const top = close.y - box.y
      const bottom = box.y + box.height - (close.y + close.height)
      const right = box.x + box.width - (close.x + close.width)
      console.log(`the tab's × inset: top ${top.toFixed(2)}, bottom ${bottom.toFixed(2)}, right ${right.toFixed(2)}`)
      expect(Math.abs(top - right), `top ${top} against right ${right}`).toBeLessThanOrEqual(0.5)
      expect(Math.abs(bottom - right), `bottom ${bottom} against right ${right}`).toBeLessThanOrEqual(0.5)
    }

    // The date picker's month steps beside the month's capital.
    await gotoSection(page, 'Calendar')
    await page.locator('.calendar-nav-pick').first().click()
    const picker = page.locator('.calendar-date-picker')
    await picker.waitFor()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      const title = picker.locator('.calendar-date-picker-title')
      const cap = await firstCapital(title)
      const ref = centre(await textInk(page, title, cap))
      for (const [i, name] of ['Previous', 'Next'].entries()) {
        const dy = centre(await glyphInk(page, picker.locator('.calendar-date-picker-step').nth(i))) - ref
        console.log(`${name} month against "${cap}", ${theme}: ${dy.toFixed(2)}px`)
      expect(Math.abs(dy), `${name} month against "${cap}", ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
      }
    }
    await page.keyboard.press('Escape')

    // "Go to Today" in the Calendar row, once the calendar is off today.
    await page.locator('.calendar-nav-btn').first().click()
    const row = page.locator('.sidebar-item', { hasText: 'Calendar' }).first()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await row.hover()
      await page.waitForTimeout(450)
      const action = row.locator('.sidebar-item-action')
      await expect(action).toBeVisible()
      const box = present(await action.boundingBox())
      expect([box.width, box.height]).toEqual([20, 20])
      const dy = centre(await glyphInk(page, action)) - centre(await textInk(page, row.locator('.sidebar-item-label'), 'C'))
      console.log(`Today's glyph against the label's "C", ${theme}: ${dy.toFixed(2)}px`)
      expect(Math.abs(dy), `Today's glyph against the label's "C", ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
    }

    // A clause row's remove stands on its field's centre.
    await gotoSection(page, 'Library')
    const shelf = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Shelf$/ }) }).first()
    await shelf.locator('.outline-item-toggle').first().click()
    await page.locator('.search-setup-actions button', { hasText: '+ Text' }).click()
    const clause = page.locator('.search-clause-row').first()
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await clause.hover()
      await page.waitForTimeout(450)
      const remove = clause.locator('.remove-button')
      const rb = present(await remove.boundingBox())
      expect([rb.width, rb.height]).toEqual([20, 20])
      const field = present(await clause.locator('.search-clause-input').first().boundingBox())
      const dy = centre(await glyphInk(page, remove)) - (field.y + field.height / 2)
      console.log(`the remove glyph against its field's centre, ${theme}: ${dy.toFixed(2)}px`)
      expect(Math.abs(dy), `the remove glyph against its field's centre, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
    }
  } finally {
    await ws.close()
  }
})

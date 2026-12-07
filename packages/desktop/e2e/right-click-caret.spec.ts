// A right-click leaves the caret where it was (A8, docs/plans/electron-port.md).
// Opening another row's menu while editing kept the editor focused but
// cleared its selection, and the caret came back at the row's start, so
// the next key landed there. Now the caret, or a selection, stays put
// through the menu and its Escape.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-10-16 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** alpha one words
*** beta two words
`

const editor = (page: Page, text: string) => page.locator('.block-editor-input', { hasText: text }).first()

/** Click into the row, then set its selection by offsets in its text. */
async function select(page: Page, text: string, start: number, end: number) {
  await editor(page, text).click()
  await page.waitForTimeout(150)
  await page.evaluate(([t, s, e]) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((x) => x.textContent === t))
    const range = document.createRange()
    range.setStart(inPage(el.firstChild), s as number)
    range.setEnd(inPage(el.firstChild), e as number)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  }, [text, start, end] as const)
}

const selection = (page: Page) =>
  page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const sel = inPage(window.getSelection())
    const row = sel.anchorNode?.parentElement?.closest('.block-editor-input')?.textContent ?? null
    return { row, start: sel.anchorOffset, end: sel.focusOffset }
  })

test('a right-click on another row keeps the caret, and typing lands where it was', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await select(page, 'alpha one words', 3, 3)
    await editor(page, 'beta two words').click({ button: 'right' })
    await expect(page.locator('.block-context-menu')).toHaveCount(1)
    expect(await selection(page)).toEqual({ row: 'alpha one words', start: 3, end: 3 })
    await page.keyboard.press('Escape')
    await expect(page.locator('.block-context-menu')).toHaveCount(0)
    await page.keyboard.type('X')
    await expect(editor(page, 'alpXha one words')).toHaveCount(1)

    // A selection stays selected through the menu too.
    await select(page, 'alpXha one words', 0, 4)
    await editor(page, 'beta two words').click({ button: 'right' })
    await expect(page.locator('.block-context-menu')).toHaveCount(1)
    await page.keyboard.press('Escape')
    expect(await selection(page)).toEqual({ row: 'alpXha one words', start: 0, end: 4 })
  } finally {
    await ws.close()
  }
})

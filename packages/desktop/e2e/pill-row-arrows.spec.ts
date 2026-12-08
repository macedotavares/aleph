// ↑/↓ keep the caret's column through rows that rest as a pill
// (`PillWidget`), as they do between text rows: the caret takes the side of
// the pill nearer the x it aims for, and a run of presses aims for where it
// started. They took the side from the direction alone: ↓ always landed left
// of the pill, ↑ always right (TASKS.md, 2026-10-13, with a recording).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import type { Page } from 'playwright'

const STAMP = '[2026-09-28 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const A = 'aa000000-0000-4000-a000-0000000000a1'
const B = 'aa000000-0000-4000-a000-0000000000b1'

// António and Beatriz are placed twice each, so both their rows in Home rest
// as pills, between two text rows longer than either pill.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** alpha beta gamma delta epsilon
*** António
${drawer(A)}*** Beatriz
${drawer(B)}*** omega psi chi phi upsilon tau
*** pi rho
*** mais coisas
**** [[id:${A}][António]]
**** [[id:${B}][Beatriz]]
`

/** Where the caret is: a pill's slot, or an offset in a text row. */
function where(page: Page) {
  return page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const a = document.activeElement as HTMLElement | null
    if (a?.matches('[data-pill-widget]')) return `${a.textContent} ${String(a.dataset['slot'])}`
    if (!a?.classList.contains('block-editor-input')) return `other ${String(a?.className)}`
    const s = inPage(getSelection())
    const r = document.createRange()
    r.selectNodeContents(a)
    r.setEnd(inPage(s.focusNode), s.focusOffset)
    const text = inPage(a.textContent).replace(/\u200b/g, '')
    return `${String(text.split(' ')[0])} ${r.toString().replace(/\u200b/g, '').length}/${text.length}`
  })
}

async function caretIn(page: Page, first: string, at: 'start' | 'end') {
  await page.locator('.block-editor-input', { hasText: new RegExp(`^${first}`) }).first().click()
  await page.evaluate(({ first, at }) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = inPage([...document.querySelectorAll<HTMLElement>('.block-editor-input')].find((e) => inPage(e.textContent).startsWith(first)))
    el.focus()
    const t = el.firstChild as Text
    inPage(getSelection()).collapse(t, at === 'start' ? 0 : t.length)
  }, { first, at })
}

async function step(page: Page, key: string, expected: string) {
  await page.keyboard.press(key)
  await expect.poll(() => where(page), key).toBe(expected)
}

test('↑/↓ keep the caret’s column through pill rows', async () => {
  const ws = await launchWith(ORG)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await expect(page.locator('[data-pill-widget]')).toHaveCount(2)

    // From a row's end: right of each pill, then the end of the long row
    // below, the column kept through both pills; a short row pulls it in.
    await caretIn(page, 'alpha', 'end')
    await step(page, 'ArrowDown', 'António caretRight')
    await step(page, 'ArrowDown', 'Beatriz caretRight')
    await step(page, 'ArrowDown', 'omega 29/29')
    await step(page, 'ArrowDown', 'pi 6/6')

    // From a row's start: left of each pill, then the start above.
    await caretIn(page, 'omega', 'start')
    await step(page, 'ArrowUp', 'Beatriz caretLeft')
    await step(page, 'ArrowUp', 'António caretLeft')
    await step(page, 'ArrowUp', 'alpha 0/30')

    // A side picked by hand is the column: right of António, ↓ lands right
    // of Beatriz, and from there the run aims for it.
    await caretIn(page, 'omega', 'start')
    await step(page, 'ArrowUp', 'Beatriz caretLeft')
    await step(page, 'ArrowUp', 'António caretLeft')
    await step(page, 'ControlOrMeta+ArrowRight', 'António caretRight')
    await step(page, 'ArrowDown', 'Beatriz caretRight')
    await step(page, 'ArrowUp', 'António caretRight')

    // Opt still moves by paragraph: the start of the row above.
    await step(page, 'Alt+ArrowUp', 'alpha 0/30')
  } finally {
    await ws.close()
  }
})

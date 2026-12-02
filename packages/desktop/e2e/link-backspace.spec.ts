// Backspace beside a link to a node at the end of a row deletes the link. The
// editor pads a trailing link with a zero-width space; the browser's Backspace
// took that padding and the input path put it back, so the link stayed for any
// number of presses (the user's report, 2026-12-02).

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-12-02 Wed 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PERSON = 'cs000000-0000-4000-a000-000000000001'
const SENTENCE = 'cs000000-0000-4000-a000-000000000002'
const ALONE = 'cs000000-0000-4000-a000-000000000003'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Meeting
**** Met [[id:${PERSON}][Jo Silva]]
${drawer(SENTENCE)}**** [[id:${PERSON}][Jo Silva]]
${drawer(ALONE)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Jo Silva  :pessoa:
${drawer(PERSON)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** pessoa
`

test('Backspace after a link at the end of a row removes the link', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const meeting = page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Meeting$/ }) }).first()
    const sentence = meeting.locator(`.outline-item-row[data-row-block-id="${SENTENCE}"]`).first()
    const alone = meeting.locator(`.outline-item-row[data-row-block-id="${ALONE}"]`).first()
    if (!(await sentence.isVisible())) await meeting.locator('.outline-item-bullet').first().click()

    const caretAtEnd = (row: typeof sentence) =>
      row.locator('.block-editor-input').evaluate((el: HTMLElement) => {
        el.focus()
        const range = document.createRange()
        range.selectNodeContents(el)
        range.collapse(false)
        const sel = getSelection()
        sel?.removeAllRanges()
        sel?.addRange(range)
      })

    // A sentence ending in the link: one Backspace takes the link, and the
    // space before it, and the text stays.
    await caretAtEnd(sentence)
    await page.keyboard.press('Backspace')
    await expect(sentence.locator('.inline-link')).toHaveCount(0)
    await expect.poll(() => sentence.locator('.block-editor-input').evaluate((el) => el.textContent.replaceAll('\u200B', ''))).toBe('Met')

    // A row of the link alone: one Backspace empties it, the next removes the row.
    await caretAtEnd(alone)
    await page.keyboard.press('Backspace')
    await expect(alone.locator('.inline-link')).toHaveCount(0)
    await page.keyboard.press('Backspace')
    await expect(alone).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

// A date picked from the @ menu shows its year once, with the caret after its
// link (backlog #1514: "Sunday, 3 January 2027|2027"). The link's label named
// the year, and the stylesheet that draws a day's year after its link
// (lib/day-years.ts) drew it again, the caret between the two. The node pick
// between two of a row's words is held here too.

import { expect, test, type Locator } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { drawer } from '../test-support/org-headings.js'

const ROW = 'md000000-0000-4000-a000-000000000001'
const OTHER = 'md000000-0000-4000-a000-000000000002'
const MIDDLE = 'md000000-0000-4000-a000-000000000003'
const GASPAR = 'md000000-0000-4000-a000-000000000004'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Trip from
${drawer(ROW)}*** Leave on
${drawer(OTHER)}*** Call later
${drawer(MIDDLE)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Gaspar
${drawer(GASPAR)}`

/** A day of another year than any this spec runs in: its link draws the year after its label. */
const DAY = 'Thursday, 27 December'
const YEAR = '2012'

/** What the link shows: its text, and the year its stylesheet draws after it. */
async function shown(link: Locator): Promise<string> {
  return link.evaluate((el) => {
    const after = getComputedStyle(el, '::after').content
    return `${el.textContent}${after.startsWith('"') ? after.slice(1, -1) : ''}`
  })
}

test('a date picked from the @ menu shows its year once, with the caret after its link', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = page.locator(`.outline-item-row[data-row-block-id="${ROW}"] .block-editor-input`).first()
    await editor.click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(` @27 December ${YEAR}`, { delay: 30 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText(`${DAY} ${YEAR}`)
    await page.keyboard.press('Enter')
    const link = editor.locator('.inline-link')
    await expect.poll(() => shown(link)).toBe(`${DAY} ${YEAR}`)
    await expect(link).toHaveText(DAY)
    await page.keyboard.type(' x', { delay: 30 })
    await expect(editor).toHaveText(`Trip from ${DAY} x`)
    await expect.poll(() => workspaceText(ws.dir)).toMatch(new RegExp(`\\*\\*\\* Trip from \\[\\[id:[0-9a-f-]+\\]\\[${DAY}\\]\\] x\\n`))

    // The day exists now: a second pick of it, in another row of words,
    // lands the same way.
    const other = page.locator(`.outline-item-row[data-row-block-id="${OTHER}"] .block-editor-input`).first()
    await other.click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(` @27 December ${YEAR}`, { delay: 30 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText(`${DAY} ${YEAR}`)
    await page.keyboard.press('Enter')
    await page.keyboard.type(' y', { delay: 30 })
    await expect(other).toHaveText(`Leave on ${DAY} y`)
    await expect.poll(() => shown(other.locator('.inline-link'))).toBe(`${DAY} ${YEAR}`)
  } finally {
    await ws.close()
  }
})

test('a node picked from the @ menu between two words lands between them', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    const editor = page.locator(`.outline-item-row[data-row-block-id="${MIDDLE}"] .block-editor-input`).first()
    await editor.click()
    await page.keyboard.press(lineEndKey)
    for (const _ of ' later') await page.keyboard.press('ArrowLeft')
    await page.keyboard.type(' @Gas', { delay: 30 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Gaspar')
    await page.keyboard.press('Enter')
    await page.keyboard.type('!', { delay: 30 })
    await expect(editor).toHaveText('Call Gaspar! later')
    await expect.poll(() => workspaceText(ws.dir)).toMatch(new RegExp(`\\*\\*\\* Call \\[\\[id:${GASPAR}\\]\\[Gaspar\\]\\]! later\\n`))
  } finally {
    await ws.close()
  }
})

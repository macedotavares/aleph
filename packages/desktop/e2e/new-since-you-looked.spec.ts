// New since you last looked (backlog #132, docs/plans/new-since-you-looked.md):
// a search node's results that joined it since its last look take a light
// mark, in place. The first look marks nothing, the next look clears the mark,
// and the last look is kept across a relaunch.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { drawer } from '../test-support/org-headings.js'
import { editorWithText, exactly } from './rows.js'

const FERRY = 'ns132000-0000-4000-a000-000000000001'

const HOME = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Ferry notes
${drawer(FERRY, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"text","text":"ferry"}]}}\n')}*** ferry timetable
*** ferry fares
*** Harbour
*** Lighthouse
`

/** The search node's own item: its row and its results. */
const searchItem = (page: Page) => page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Ferry notes$/ }) }).first()

/** A result's row under the open search node, by its text. */
const result = (page: Page, text: string) =>
  searchItem(page)
    .locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: new RegExp(`^${text}\u200b?$`) }) })
    .first()

/** The results the mark is on, sorted. */
function marked(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.outline-item-row.is-new-result .block-editor-input')].map((el) => el.textContent.replace(/\u200b/g, '').trim()).sort(),
  )
}

/** The search node's row opened or folded from its own text, by its keys. */
async function toggle(page: Page, open: boolean): Promise<void> {
  await editorWithText(page, 'Ferry notes').click()
  await page.keyboard.press(open ? 'ControlOrMeta+ArrowDown' : 'ControlOrMeta+ArrowUp')
  await page.keyboard.press('Escape')
}

/** A word typed at the end of a row outside the search node: the last row with the text is the one outside it. */
async function append(page: Page, text: string, words: string): Promise<void> {
  await page
    .locator('.block-editor-input', { hasText: exactly(text) })
    .last()
    .click()
  await page.keyboard.press(lineEndKey)
  await page.keyboard.type(words)
  await page.keyboard.press('Escape')
}

test('a row that joins a search while it is folded is marked at the next look, and the look after clears it', async () => {
  const ws = await launchWith(HOME)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await toggle(page, true)
    await expect(result(page, 'ferry fares')).toBeVisible()
    // The first look marks nothing.
    expect(await marked(page)).toEqual([])
    await toggle(page, false)
    await expect(result(page, 'ferry fares')).toHaveCount(0)

    await append(page, 'Harbour', ' ferry')
    await toggle(page, true)
    await expect(result(page, 'Harbour ferry')).toHaveClass(/is-new-result/)
    expect(await marked(page)).toEqual(['Harbour ferry'])
    await expect(result(page, 'ferry fares')).not.toHaveClass(/is-new-result/)

    // While it is open, a row that joins is marked as it arrives.
    await append(page, 'Lighthouse', ' ferry')
    await expect.poll(() => marked(page)).toEqual(['Harbour ferry', 'Lighthouse ferry'])

    await toggle(page, false)
    await toggle(page, true)
    await expect(result(page, 'Lighthouse ferry')).toBeVisible()
    expect(await marked(page)).toEqual([])
  } finally {
    await ws.close()
  }
})

test('on the search node’s page, the last look is kept across a relaunch', async () => {
  const ws = await launchWith(HOME)
  let { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await searchItem(page).locator('.outline-item-bullet').first().click()
    await expect(editorWithText(page, 'ferry timetable')).toBeVisible()
    expect(await marked(page)).toEqual([])

    // Storage reaches the disk some seconds after a write, and a quit does not flush it.
    await page.waitForTimeout(7000)
    page = await ws.relaunch()
    await gotoSection(page, 'Notebook')
    await append(page, 'Harbour', ' ferry')
    await searchItem(page).locator('.outline-item-bullet').first().click()
    await expect(editorWithText(page, 'Harbour ferry')).toBeVisible()
    await expect.poll(() => marked(page)).toEqual(['Harbour ferry'])
  } finally {
    await ws.close()
  }
})

test('a new result’s wash goes when the row is clicked into, and only that row’s (backlog #132)', async () => {
  const ws = await launchWith(HOME)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await toggle(page, true)
    await expect(result(page, 'ferry fares')).toBeVisible()
    await toggle(page, false)
    await append(page, 'Harbour', ' ferry')
    await append(page, 'Lighthouse', ' ferry')
    await toggle(page, true)
    await expect.poll(() => marked(page)).toEqual(['Harbour ferry', 'Lighthouse ferry'])

    await result(page, 'Harbour ferry').locator('.block-editor-input').click()
    await expect(result(page, 'Harbour ferry')).not.toHaveClass(/is-new-result/)
    expect(await marked(page)).toEqual(['Lighthouse ferry'])
    await page.keyboard.press('Escape')
    expect(await marked(page)).toEqual(['Lighthouse ferry'])
  } finally {
    await ws.close()
  }
})

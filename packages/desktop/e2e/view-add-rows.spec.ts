import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { madeAt } from '../test-support/org-headings.js'
import { editorWithText, rowOf } from './rows.js'

// Adding rows to a list a view sorts, groups or filters
// (macedotavares/aleph-backlog#2153). In the file a new row goes right after
// the row it was made under, in the person's own order.

const { drawer } = madeAt('[2026-10-09 Fri 09:00]')
const id = (n: number) => `v2000000-0000-4000-a000-0000000001${String(n).padStart(2, '0')}`
const LIST = id(0)

const VIEWS = {
  'sorted by text': ':SORT: text\n',
  'sorted by date edited': ':SORT: edited desc\n',
  grouped: ':GROUP: field status\n',
  filtered: ':FILTER_QUERY: {"filter":{"kind":"all","children":[{"kind":"text","text":"medlar"}]}}\n',
}

/** Home › Fruit, holding Pear, Apple and Medlar in that order, with `view` on it. */
function fruit(view: string): string {
  return `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Fruit
${drawer(LIST, view)}**** Pear
${drawer(id(1), `:status: [[id:${id(11)}][To do]]\n`)}**** Apple
${drawer(id(2), `:status: [[id:${id(12)}][Doing]]\n`)}**** Medlar
${drawer(id(3), `:status: [[id:${id(11)}][To do]]\n`)}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** status
${drawer(id(10), ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n')}**** Options
${drawer(id(13), ':KIND: options\n')}***** To do
${drawer(id(11))}***** Doing
${drawer(id(12))}`
}

/** Fruit's rows as the file holds them. */
function inFile(ws: Workspace): string[] {
  const lines = workspaceText(ws.dir).split('\n')
  const from = lines.indexOf('*** Fruit')
  const rest = lines.slice(from + 1)
  const end = rest.findIndex((l) => /^\*{1,3} /.test(l))
  return rest.slice(0, end === -1 ? undefined : end).flatMap((l) => (/^\*{4}( |$)/.test(l) ? [l.slice(5)] : []))
}

async function openFruit(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await rowOf(page, LIST).locator('.outline-item-bullet').first().click()
  await editorWithText(page, 'Medlar').waitFor()
}

for (const [name, view] of Object.entries(VIEWS)) {
  test(`${name}: Enter makes a row each time, after the row it was made under in the file`, async () => {
    const ws = await launchWith(fruit(view))
    try {
      const { page } = ws
      await openFruit(page)
      await editorWithText(page, 'Medlar').click()
      await page.keyboard.press(lineEndKey)
      for (const text of ['Zucchini', 'Banana', 'Cherry']) {
        await page.keyboard.press('Enter')
        await page.keyboard.type(text, { delay: 30 })
        await expect(editorWithText(page, text)).toBeFocused()
      }
      await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medlar', 'Zucchini', 'Banana', 'Cherry'])
    } finally {
      await ws.close()
    }
  })
}

test("sorted: Enter in a row's middle and at its start goes beside the row in the file", async () => {
  const ws = await launchWith(fruit(VIEWS['sorted by text']))
  try {
    const { page } = ws
    await openFruit(page)
    await editorWithText(page, 'Medlar').click()
    await page.keyboard.press(lineEndKey)
    // The middle: "Medl" stays, "ar" is a row of its own after it.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medl', 'ar'])
    // The start: a row above, in the file right before it.
    await expect(editorWithText(page, 'ar')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medl', '', 'ar'])
  } finally {
    await ws.close()
  }
})

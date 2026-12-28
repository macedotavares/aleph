import { present } from '@aleph/shared'
import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileHolding, gotoSection, launchWith, workspaceText, type Workspace } from './workspace.js'
import { lineEndKey } from './line-keys.js'
import { madeAt } from '../test-support/org-headings.js'
import { editorWithText, rowOf } from './rows.js'

// Adding rows to a list a view sorts, groups or filters
// (macedotavares/aleph-backlog#2153). In the file a new row goes right after
// the row it was made under, in the person's own order. On screen it stays
// where it was made until the page is next opened, whatever the view says of
// it, and every row keeps its place as the text comes and goes.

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

declare global {
  interface Window {
    __viewAddRead: () => string[]
    __viewAddFrame: Promise<string[]>
  }
}

/** Fruit's own rows as the pane under the main page draws them, in order: under its row, or on its page. */
function drawn(): string[] {
  const main = document.querySelector('.app-main:not(.app-main--side)')
  if (main === null) return []
  const title = main.querySelector('.hoist-title-wrapper .hoist-title')?.textContent ?? ''
  const list = title.startsWith('Fruit')
    ? null
    : main.querySelector('.outline-item-row[data-row-block-id="v2000000-0000-4000-a000-000000000100"]')?.closest('.outline-item')
  if (list === undefined) return []
  return [...(list ?? main).querySelectorAll('.outline-item-row[data-row-key][data-placement-id]:not(.is-group-header)')]
    .filter((row) => (row.closest('.outline-item')?.parentElement?.closest('.outline-item') ?? null) === list)
    .map((row) => (row.querySelector('.block-editor-input, .clone-pill')?.textContent ?? '').replace(/[\u200b\ufeff]/gu, ''))
}
const onScreen = (page: Page): Promise<string[]> => page.evaluate(drawn)

/** Another page, and back: the list is opened again. */
async function awayAndBack(page: Page): Promise<void> {
  await gotoSection(page, 'Library')
  await expect.poll(() => onScreen(page)).toEqual([])
  await gotoSection(page, 'Notebook')
  await editorWithText(page, 'Medlar').waitFor()
}

/** What the page draws in the first frame after `key`. */
async function firstFrame(page: Page, key: string): Promise<string[]> {
  await page.evaluate(`window.__viewAddRead = ${drawn.toString()}`)
  await page.evaluate(() => {
    window.__viewAddFrame = new Promise((resolve) => {
      const onKey = () => {
        requestAnimationFrame(() => {
          resolve(window.__viewAddRead())
        })
      }
      // On the window: a selection's own keys stop at the document.
      window.addEventListener('keydown', onKey, { capture: true, once: true })
    })
  })
  await page.keyboard.press(key)
  return page.evaluate(() => window.__viewAddFrame)
}

/** The order each list opens in, before and after the three rows are added. */
const ORDERS: Record<keyof typeof VIEWS, { before: string[]; reopened: string[] }> = {
  'sorted by text': { before: ['Apple', 'Medlar', 'Pear'], reopened: ['Apple', 'Banana', 'Cherry', 'Medlar', 'Pear', 'Zucchini'] },
  'sorted by date edited': { before: ['Pear', 'Apple', 'Medlar'], reopened: ['Cherry', 'Banana', 'Zucchini', 'Pear', 'Apple', 'Medlar'] },
  grouped: { before: ['Pear', 'Medlar', 'Apple'], reopened: ['Pear', 'Medlar', 'Zucchini', 'Banana', 'Cherry', 'Apple'] },
  filtered: { before: ['Medlar'], reopened: ['Medlar'] },
}

for (const [name, view] of Object.entries(VIEWS) as Array<[keyof typeof VIEWS, string]>) {
  test(`${name}: rows added one after another stay in the order typed until the page is opened again`, async () => {
    const ws = await launchWith(fruit(view))
    try {
      const { page } = ws
      await openFruit(page)
      const { before, reopened } = ORDERS[name]
      await expect.poll(() => onScreen(page)).toEqual(before)
      const at = before.indexOf('Medlar') + 1
      const withRows = (...added: string[]) => [...before.slice(0, at), ...added, ...before.slice(at)]
      await editorWithText(page, 'Medlar').click()
      await page.keyboard.press(lineEndKey)
      // The caret settles, and what a row made here takes is read ahead.
      await page.waitForTimeout(300)
      const added: string[] = []
      for (const text of ['Zucchini', 'Banana', 'Cherry']) {
        // The empty row stands in its place in the key's own frame.
        expect(await firstFrame(page, 'Enter')).toEqual(withRows(...added, ''))
        added.push(text)
        await page.keyboard.type(text, { delay: 30 })
        await expect(editorWithText(page, text)).toBeFocused()
        expect(await onScreen(page)).toEqual(withRows(...added))
      }
      await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medlar', 'Zucchini', 'Banana', 'Cherry'])
      expect(await onScreen(page)).toEqual(withRows(...added))
      // Leaving the row moves nothing, nor does folding the list.
      await page.keyboard.press('Escape')
      await page.waitForTimeout(400)
      expect(await onScreen(page)).toEqual(withRows(...added))
      await rowOf(page, LIST).locator('.outline-item-bullet').first().click()
      await expect.poll(() => onScreen(page)).toEqual([])
      await rowOf(page, LIST).locator('.outline-item-bullet').first().click()
      await expect.poll(() => onScreen(page)).toEqual(withRows(...added))
      await awayAndBack(page)
      await expect.poll(() => onScreen(page)).toEqual(reopened)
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

/** The row of one block dragged by its bullet to just under another's, at its depth; with Option, its clone. */
async function dropUnder(page: Page, from: string, under: string, alt = false): Promise<void> {
  const box = present(await rowOf(page, from).locator('.outline-item-bullet').first().boundingBox())
  const dot = present(await rowOf(page, under).locator('.outline-item-bullet').first().boundingBox())
  const row = present(await rowOf(page, under).boundingBox())
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  if (alt) await page.keyboard.down('Alt')
  await page.mouse.move(dot.x + dot.width / 2, row.y + row.height - 3, { steps: 12 })
  await page.mouse.up()
  if (alt) await page.keyboard.up('Alt')
}

/** Fruit sorted by text, with its page open. */
async function sortedPage(): Promise<Workspace> {
  const ws = await launchWith(
    fruit(VIEWS['sorted by text']).replace('** Properties\n', `*** Basket\n${drawer(id(20))}**** Yam\n${drawer(id(21))}** Properties\n`),
  )
  await openFruit(ws.page)
  await expect.poll(() => onScreen(ws.page)).toEqual(['Apple', 'Medlar', 'Pear'])
  return ws
}

test('sorted: the + row, a paste and a Duplicate stay where they were made, and Enter in a row above them goes right after it', async () => {
  const ws = await sortedPage()
  try {
    const { page, app } = ws
    await rowOf(page, LIST).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title').last()).toHaveText('Fruit')
    await page.locator('.app-main:not(.app-main--side) .outline-item-add-row').last().click()
    await page.keyboard.type('Aubergine', { delay: 20 })
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Medlar', 'Pear', 'Aubergine'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medlar', 'Aubergine'])
    // Two lines pasted at the end of Apple: rows after it, in their order.
    await app.evaluate(({ clipboard }) => {
      void clipboard.writeText('* Zest\n* Berry\n')
    })
    await editorWithText(page, 'Apple').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('ControlOrMeta+v')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Berry', 'Medlar', 'Pear', 'Aubergine'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Zest', 'Berry', 'Medlar', 'Aubergine'])
    await editorWithText(page, 'Pear').click()
    expect(await firstFrame(page, 'ControlOrMeta+d')).toEqual(['Apple', 'Zest', 'Berry', 'Medlar', 'Pear', 'Pear', 'Aubergine'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Pear', 'Apple', 'Zest', 'Berry', 'Medlar', 'Aubergine'])
    await editorWithText(page, 'Apple').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Quince', { delay: 20 })
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Quince', 'Zest', 'Berry', 'Medlar', 'Pear', 'Pear', 'Aubergine'])
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Aubergine', 'Berry', 'Medlar', 'Pear', 'Pear', 'Quince', 'Zest'])
  } finally {
    await ws.close()
  }
})

test('sorted: a row dropped from another list stays at the line, and Option leaves a clone there once', async () => {
  const ws = await sortedPage()
  try {
    const { page } = ws
    await rowOf(page, id(20)).locator('.outline-item-bullet').first().click()
    await editorWithText(page, 'Yam').waitFor()
    await dropUnder(page, id(21), id(2))
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Yam', 'Medlar', 'Pear'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Yam', 'Medlar'])
    // The drop's undo takes it back, its redo brings it where it was dropped.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Medlar', 'Pear'])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Yam', 'Medlar', 'Pear'])
    await dropUnder(page, id(20), id(3), true)
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Yam', 'Medlar', 'Basket', 'Pear'])
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Basket', 'Medlar', 'Pear', 'Yam'])
  } finally {
    await ws.close()
  }
})

test('sorted: an undo takes an added row away and a redo brings it back where it was, a reload from outside moves none', async () => {
  const ws = await sortedPage()
  try {
    const { page } = ws
    await editorWithText(page, 'Apple').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Zest', { delay: 20 })
    await page.keyboard.press('Enter')
    await page.keyboard.type('Berry', { delay: 20 })
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Berry', 'Medlar', 'Pear'])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', '', 'Medlar', 'Pear'])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Medlar', 'Pear'])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Berry', 'Medlar', 'Pear'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Zest', 'Berry', 'Medlar'])
    // Another app renames Pear and adds a row: that one goes to its sorted place.
    const file = fileHolding(ws.dir, LIST)
    const text = readFileSync(file, 'utf8')
    const changed = text
      .replace(/^(\*+) Pear$/m, '$1 Peach')
      .replace(/^(\*+) Medlar$/m, (heading, stars: string) => `${stars} Lime\n${drawer(id(30))}${heading}`)
    expect(changed).not.toBe(text)
    writeFileSync(file, changed)
    await expect.poll(() => onScreen(page), { timeout: 20_000 }).toEqual(['Apple', 'Zest', 'Berry', 'Lime', 'Medlar', 'Peach'])
    // The sort cleared shows the file's order, and its undo sorts every row.
    await page.locator('.view-chip-clear').first().click()
    await expect.poll(() => onScreen(page)).toEqual(['Peach', 'Apple', 'Zest', 'Berry', 'Lime', 'Medlar'])
    await editorWithText(page, 'Apple').click()
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Berry', 'Lime', 'Medlar', 'Peach', 'Zest'])
  } finally {
    await ws.close()
  }
})

test('sorted: rows added in a list open in two panes stay in both, and are sorted once neither shows it', async () => {
  const ws = await sortedPage()
  try {
    const { page } = ws
    await editorWithText(page, 'Fruit').click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Open to the side' }).click()
    const side = page.locator('.side-pane')
    const inSide = () => side.locator('.outline-item-row[data-placement-id] .block-editor-input').allTextContents()
    await expect.poll(inSide).toEqual(['Apple', 'Medlar', 'Pear'])
    await editorWithText(page, 'Apple').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Zest', { delay: 20 })
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Medlar', 'Pear'])
    await expect.poll(inSide).toEqual(['Apple', 'Zest', 'Medlar', 'Pear'])
    // The page left on one side: the other still shows the row where it was made.
    await gotoSection(page, 'Library')
    await expect.poll(inSide).toEqual(['Apple', 'Zest', 'Medlar', 'Pear'])
    await gotoSection(page, 'Notebook')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Medlar', 'Pear'])
  } finally {
    await ws.close()
  }
})

/** The status Fruit's row `text` holds in the file; null for none. */
function statusOf(ws: Workspace, text: string): string | null {
  const [, after = ''] = workspaceText(ws.dir).split(`**** ${text}\n`)
  return /^\*{7} \[\[id:[^\]]+\]\[([^\]]+)\]\]$/m.exec(after.split(/^\*{1,4} /m)[0] ?? '')?.[1] ?? null
}

test('grouped: a row added in a group takes its value, one undo takes the row and the value, and a row dropped in keeps the place and the value', async () => {
  const yam = `*** Basket\n${drawer(id(20))}**** Yam\n${drawer(id(21), `:status: [[id:${id(11)}][To do]]\n`)}**** Leek\n${drawer(id(22))}`
  const ws = await launchWith(fruit(VIEWS.grouped).replace('** Properties\n', `**** Fig\n${drawer(id(4))}${yam}** Properties\n`))
  try {
    const { page } = ws
    await openFruit(page)
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Fig'])
    const add = async (under: string, text: string) => {
      await editorWithText(page, under).click()
      await page.keyboard.press(lineEndKey)
      await page.waitForTimeout(300)
      await page.keyboard.press('Enter')
      await expect(editorWithText(page, '')).toBeFocused()
      if (text !== '') await page.keyboard.type(text, { delay: 20 })
    }
    await add('Apple', 'Zest')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Zest', 'Fig'])
    await expect.poll(() => statusOf(ws, 'Zest')).toBe('Doing')
    // Among the rows with no value it takes none.
    await add('Fig', 'Yew')
    await expect.poll(() => inFile(ws)).toContain('Yew')
    await page.waitForTimeout(500)
    expect(statusOf(ws, 'Yew')).toBeNull()
    expect(await onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Zest', 'Fig', 'Yew'])

    // An empty row: one undo for the row with its value, one redo for both.
    await add('Pear', '')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', '', 'Medlar', 'Apple', 'Zest', 'Fig', 'Yew'])
    const values = () => workspaceText(ws.dir).split(`******* [[id:${id(11)}]`).length - 1
    await expect.poll(values).toBe(4)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Zest', 'Fig', 'Yew'])
    await expect.poll(values).toBe(3)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', '', 'Medlar', 'Apple', 'Zest', 'Fig', 'Yew'])
    await expect.poll(values).toBe(4)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(values).toBe(3)

    // Yam, "To do" in its basket, dropped under Apple is "Doing"; one undo puts back its place and its value.
    await rowOf(page, id(20)).locator('.outline-item-bullet').first().click()
    await editorWithText(page, 'Yam').waitFor()
    await dropUnder(page, id(21), id(2))
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Yam', 'Zest', 'Fig', 'Yew'])
    await expect.poll(() => statusOf(ws, 'Yam')).toBe('Doing')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Zest', 'Fig', 'Yew'])
    await expect.poll(() => statusOf(ws, 'Yam')).toBe('To do')
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => statusOf(ws, 'Yam')).toBe('Doing')
    // A clone left by Option gives its node the value too.
    await dropUnder(page, id(22), id(1), true)
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Leek', 'Medlar', 'Apple', 'Yam', 'Zest', 'Fig', 'Yew'])
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Leek', 'Medlar', 'Apple', 'Yam', 'Zest', 'Fig', 'Yew'])
  } finally {
    await ws.close()
  }
})

/** The caret at the end of a row, settled: what its Tab and Shift+Tab need is read ahead. */
async function settleIn(page: Page, text: string): Promise<void> {
  await editorWithText(page, text).click()
  await page.keyboard.press(lineEndKey)
  await page.waitForTimeout(400)
}

/** From the row of `text` on, `rows` rows selected by the keyboard. */
async function selectRows(page: Page, text: string, rows: number): Promise<void> {
  await settleIn(page, text)
  for (let i = 0; i < rows; i++) await page.keyboard.press('Shift+ArrowDown')
}

/** Fruit with two rows of its own under Apple, and two rows after it. */
const nested = (view: string) =>
  fruit(view)
    .replace(`**** Medlar\n`, `***** Zest\n${drawer(id(40), `:status: [[id:${id(11)}][To do]]\n`)}***** Core\n${drawer(id(41))}**** Medlar\n`)
    .replace('** Properties\n', `*** Basket\n${drawer(id(42))}*** Crate\n${drawer(id(43))}** Properties\n`)

test('sorted: a row being written stays put as Tab and Shift+Tab take it in and out', async () => {
  const ws = await launchWith(fruit(VIEWS['sorted by text']))
  try {
    const { page } = ws
    await openFruit(page)
    await settleIn(page, 'Medlar')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Aubergine', { delay: 20 })
    await page.waitForTimeout(400)
    expect(await firstFrame(page, 'Tab')).toEqual(['Apple', 'Medlar', 'Pear'])
    await page.waitForTimeout(400)
    expect(await firstFrame(page, 'Shift+Tab')).toEqual(['Apple', 'Medlar', 'Aubergine', 'Pear'])
    await expect(editorWithText(page, 'Aubergine')).toBeFocused()
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medlar', 'Aubergine'])
    // With no pause between the keys, and a row after it.
    await page.keyboard.press('Enter')
    await page.keyboard.type('Banana')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medlar', 'Aubergine', 'Banana'])
    await page.waitForTimeout(1500)
    expect(await onScreen(page)).toEqual(['Apple', 'Medlar', 'Aubergine', 'Banana', 'Pear'])
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Aubergine', 'Banana', 'Medlar', 'Pear'])
  } finally {
    await ws.close()
  }
})

test('sorted: Tab puts a row last in the list, and a selection Tab or Shift+Tab moves stays in its order', async () => {
  const ws = await launchWith(nested(VIEWS['sorted by text']))
  try {
    const { page } = ws
    await openFruit(page)
    await selectRows(page, 'Basket', 2)
    expect(await firstFrame(page, 'Tab')).toEqual(['Apple', 'Medlar', 'Pear', 'Basket', 'Crate'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Medlar', 'Basket', 'Crate'])
    await page.waitForTimeout(500)
    expect(await onScreen(page)).toEqual(['Apple', 'Medlar', 'Pear', 'Basket', 'Crate'])
    await page.keyboard.press('Escape')
    await rowOf(page, id(2)).locator('.outline-item-bullet').first().click()
    await editorWithText(page, 'Zest').waitFor()
    await selectRows(page, 'Zest', 2)
    expect(await firstFrame(page, 'Shift+Tab')).toEqual(['Apple', 'Zest', 'Core', 'Medlar', 'Pear', 'Basket', 'Crate'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', 'Zest', 'Core', 'Medlar', 'Basket', 'Crate'])
    await page.waitForTimeout(500)
    expect(await onScreen(page)).toEqual(['Apple', 'Zest', 'Core', 'Medlar', 'Pear', 'Basket', 'Crate'])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Medlar', 'Pear', 'Basket', 'Crate'])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Core', 'Medlar', 'Pear', 'Basket', 'Crate'])
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Basket', 'Core', 'Crate', 'Medlar', 'Pear', 'Zest'])
  } finally {
    await ws.close()
  }
})

// The main process's way: the link its rows leave turns back into a clone of its node.
test('sorted: the rows Shift+Tab takes out from under a link stay after it, as it turns back into its node', async () => {
  const ws = await launchWith(
    fruit(VIEWS['sorted by text'])
      .replace(`**** Medlar\n`, `**** [[id:${id(42)}][Basket]]\n${drawer(id(44))}***** Zest\n${drawer(id(40))}***** Core\n${drawer(id(41))}**** Medlar\n`)
      .replace('** Properties\n', `*** Basket\n${drawer(id(42))}** Properties\n`),
  )
  try {
    const { page } = ws
    await openFruit(page)
    await rowOf(page, id(44)).locator('.outline-item-bullet').first().click()
    await editorWithText(page, 'Zest').waitFor()
    await selectRows(page, 'Zest', 2)
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Basket', 'Zest', 'Core', 'Medlar', 'Pear'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple', `[[ref:${id(42)}][Basket]]`, 'Zest', 'Core', 'Medlar'])
    await page.waitForTimeout(800)
    expect(await onScreen(page)).toEqual(['Apple', 'Basket', 'Zest', 'Core', 'Medlar', 'Pear'])
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Basket', 'Core', 'Medlar', 'Pear', 'Zest'])
  } finally {
    await ws.close()
  }
})

test('grouped: a row Tab or Shift+Tab brings in takes the value of the group, and one undo gives back its place and its value', async () => {
  const ws = await launchWith(nested(VIEWS.grouped))
  const zest = () => /\[status\]\]\n\*+ \[\[id:[^\]]+\]\[([^\]]+)\]\]/.exec(workspaceText(ws.dir).split('* Zest\n')[1] ?? '')?.[1]
  try {
    const { page } = ws
    // Closed, the list says by its own view what it groups by: Basket goes last, among the Doing ones.
    await gotoSection(page, 'Notebook')
    await settleIn(page, 'Basket')
    await page.keyboard.press('Tab')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Basket'])
    await expect.poll(() => statusOf(ws, 'Basket')).toBe('Doing')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple'])
    await expect.poll(() => workspaceText(ws.dir)).toMatch(/^\*{3} Basket$/m)
    expect(workspaceText(ws.dir).split(`[[id:${id(12)}][Doing]]`)).toHaveLength(2)

    // Zest is "To do" under Apple, which is "Doing".
    await rowOf(page, id(2)).locator('.outline-item-bullet').first().click()
    await editorWithText(page, 'Zest').waitFor()
    await settleIn(page, 'Zest')
    expect(await firstFrame(page, 'Shift+Tab')).toEqual(['Pear', 'Medlar', 'Apple', 'Zest'])
    await expect.poll(zest).toBe('Doing')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple'])
    await expect.poll(zest).toBe('To do')
    await expect(editorWithText(page, 'Zest')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Zest'])
    await expect.poll(zest).toBe('Doing')
  } finally {
    await ws.close()
  }
})

test('filtered: a row Shift+Tab brings out stays though the filter leaves it out, until the page is opened again', async () => {
  const ws = await launchWith(fruit(VIEWS.filtered))
  try {
    const { page } = ws
    await openFruit(page)
    await settleIn(page, 'Medlar')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Zest', { delay: 20 })
    await page.waitForTimeout(400)
    await page.keyboard.press('Tab')
    await expect.poll(() => onScreen(page)).toEqual(['Medlar'])
    await expect(editorWithText(page, 'Zest')).toBeFocused()
    await page.waitForTimeout(400)
    expect(await firstFrame(page, 'Shift+Tab')).toEqual(['Medlar', 'Zest'])
    await page.waitForTimeout(500)
    expect(await onScreen(page)).toEqual(['Medlar', 'Zest'])
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Medlar'])
  } finally {
    await ws.close()
  }
})

// Its rows group by the values they kept from before the formula.
test('grouped by a property a formula sets: a row added takes no value, and stays where it was made until the page is opened again', async () => {
  const ws = await launchWith(fruit(VIEWS.grouped).replace(':VALUES: fixed\n', ':VALUES: fixed\n:SET_BY: formula\n'))
  try {
    const { page } = ws
    await openFruit(page)
    await editorWithText(page, 'Pear').click()
    await page.keyboard.press(lineEndKey)
    await page.waitForTimeout(300)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Zest', { delay: 20 })
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Zest', 'Apple', 'Medlar'])
    await page.waitForTimeout(500)
    expect(await onScreen(page)).toEqual(['Pear', 'Zest', 'Medlar', 'Apple'])
    expect(statusOf(ws, 'Zest')).toBeNull()
    await awayAndBack(page)
    await expect.poll(() => onScreen(page)).toEqual(['Pear', 'Medlar', 'Apple', 'Zest'])
  } finally {
    await ws.close()
  }
})

test('sorted, hiding done tasks: a task added there goes at its tick', async () => {
  const ws = await launchWith(fruit(':SORT: text\n:FILTER: hide-done\n'))
  try {
    const { page } = ws
    await openFruit(page)
    await editorWithText(page, 'Apple').click()
    await page.keyboard.press(lineEndKey)
    await page.waitForTimeout(300)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Zest', { delay: 20 })
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Zest', 'Medlar', 'Pear'])
    await rowOf(page, present(await editorWithText(page, 'Zest').getAttribute('data-block-id')))
      .locator('.task-checkbox')
      .first()
      .click()
    await expect.poll(() => onScreen(page)).toEqual(['Apple', 'Medlar', 'Pear'])
    await expect.poll(() => workspaceText(ws.dir)).toContain('**** DONE Zest')
  } finally {
    await ws.close()
  }
})

const LONG = 1200
const longRow = (n: number) => `Row ${String(n).padStart(4, '0')}`

test('a long sorted list, read by window, keeps the rows added deep in it where they were made', async () => {
  test.setTimeout(150_000)
  let rows = ''
  for (let n = 1; n <= LONG; n++) rows += `**** ${longRow(n)}\n${drawer(`v2000000-0000-4000-b000-${String(n).padStart(12, '0')}`)}`
  const source = fruit(':SORT: text desc\n').replace(/\*{4} Pear[\s\S]*?(?=\*\* Properties)/, rows)
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await rowOf(page, LIST).locator('.outline-item-bullet').first().dblclick()
    await editorWithText(page, longRow(LONG)).waitFor()
    const main = page.locator('.app-main:not(.app-main--side)')
    await expect
      .poll(
        async () => {
          if ((await editorWithText(page, longRow(500)).count()) > 0) return true
          await main.evaluate((el) => {
            el.scrollBy({ top: 700 })
          })
          return false
        },
        { timeout: 60_000, intervals: [60] },
      )
      .toBe(true)
    await editorWithText(page, longRow(500)).click()
    await page.keyboard.press(lineEndKey)
    // The caret settles, and what a row made here takes is read ahead.
    await page.waitForTimeout(400)
    const around = async () => {
      const all = await onScreen(page)
      const at = all.indexOf(longRow(500))
      return all.slice(at, at + 4)
    }
    const typed: string[] = []
    for (const text of ['Zucchini', 'Banana']) {
      const first = await firstFrame(page, 'Enter')
      expect(first.slice(first.indexOf(longRow(500)), first.indexOf(longRow(500)) + typed.length + 3)).toEqual([longRow(500), ...typed, '', longRow(499)])
      typed.push(text)
      await page.keyboard.type(text, { delay: 30 })
      await expect(editorWithText(page, text)).toBeFocused()
    }
    await page.waitForTimeout(600)
    expect(await around()).toEqual([longRow(500), 'Zucchini', 'Banana', longRow(499)])
    // In the file, in the person's own order, the row after 500 is 501.
    await expect
      .poll(() => {
        const all = inFile(ws)
        return all.slice(all.indexOf(longRow(500)), all.indexOf(longRow(500)) + 4)
      })
      .toEqual([longRow(500), 'Zucchini', 'Banana', longRow(501)])
    // Scrolled far away and back, the windows read again.
    await main.evaluate((el) => {
      el.scrollTo({ top: 0 })
    })
    await editorWithText(page, longRow(LONG)).waitFor()
    await expect
      .poll(
        async () => {
          if ((await editorWithText(page, longRow(499)).count()) > 0) return true
          await main.evaluate((el) => {
            el.scrollBy({ top: 700 })
          })
          return false
        },
        { timeout: 60_000, intervals: [60] },
      )
      .toBe(true)
    await expect.poll(around).toEqual([longRow(500), 'Zucchini', 'Banana', longRow(499)])
  } finally {
    await ws.close()
  }
})

test('grouped: Tab on a selection keeps each row in its group, under the row shown above it there', async () => {
  const ws = await launchWith(fruit(VIEWS.grouped))
  try {
    const { page } = ws
    await openFruit(page)
    // Shown: Pear and Medlar, to do, then Apple, doing. The file holds Apple between the two.
    await selectRows(page, 'Medlar', 1)
    expect(await firstFrame(page, 'Tab')).toEqual(['Pear', 'Apple'])
    await expect.poll(() => inFile(ws)).toEqual(['Pear', 'Apple'])
    expect(workspaceText(ws.dir)).toMatch(/^\*{5} Medlar$/m)
  } finally {
    await ws.close()
  }
})

// Where a block came from (docs/plans/mcp-and-api.md, F6). A row from
// elsewhere shows no mark of it (your answer, 2026-11-18: "i want origin
// info recorded, but not displayed at all times"): its bullet's tooltip says
// it, and a search by Origin finds it. Text pasted from outside Aleph marks
// each row the paste alone wrote, whichever way the paste lands: one line
// into an empty row, lines that split a row, rows with depth. A paste into
// your own text leaves the row yours.

import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const APP = 'og000000-0000-4000-a000-000000000001'
const PHONE = 'og000000-0000-4000-a000-000000000002'
const TYPED = 'og000000-0000-4000-a000-000000000003'
const PASTED = 'og000000-0000-4000-a000-000000000004'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Pasted
${drawer(PASTED, ':KIND: search\n:QUERY: {"filter":{"kind":"all","children":[{"kind":"origin","from":"pasted"}]}}\n')}*** HELLO FROM AN APP
${drawer(APP, ':ORIGIN: mcp Claude\n')}*** Said on the bus
${drawer(PHONE, ':ORIGIN: phone, edited\n')}*** Typed here
${drawer(TYPED)}`

const row = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"]`).first()
/** The bullet's tooltip: its times first, then the lines under them. */
const bullet = (page: Page, id: string) => row(page, id).locator('[title^="Created"]').first()

/** The origin the files give the heading whose text is `text`, or null for none. */
function originIn(dir: string, text: string): string | null | undefined {
  const at = workspaceText(dir).split('\n')
  const i = at.findIndex((l) => /^\*+ /.test(l) && l.replace(/^\*+ /, '') === text)
  if (i === -1) return undefined
  for (let j = i + 1; j < at.length && at[j] !== ':END:'; j++) {
    if (at[j]!.startsWith(':ORIGIN: ')) return at[j]!.slice(':ORIGIN: '.length)
  }
  return null
}

/** `text` on the clipboard as another app puts it, pasted where the caret is. */
async function paste(app: ElectronApplication, page: Page, text: string) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)
  await page.keyboard.press('ControlOrMeta+v')
  await page.waitForTimeout(400)
}

/** A new empty row at the end of Home, its editor focused. */
async function newRow(page: Page) {
  await page.locator('.outline-item-add-row').last().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(300)
}

/** The titles listed under the search node `title`, sorted (`live-search.spec.ts`). */
function results(page: Page, title: string): Promise<string[]> {
  return page.evaluate((own) => {
    const head = [...document.querySelectorAll('.block-editor-input')].find((el) => (el.textContent ?? '').trim() === own)
    const item = head?.closest('.outline-item')
    const out: string[] = []
    for (const el of item?.querySelectorAll('.block-editor-input') ?? []) {
      if (el === head || el.closest('.search-setup-panel')) continue
      const t = (el.textContent ?? '').trim()
      if (t && !out.includes(t)) out.push(t)
    }
    return out.sort()
  }, title)
}

test('a row from elsewhere shows no mark, and its bullet’s tooltip says where it came from', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(row(page, APP)).toBeVisible()
    await expect(page.locator('.row-origin-mark')).toHaveCount(0)
    await expect(bullet(page, APP)).toHaveAttribute('title', /\nWritten by Claude\.$/)
    await expect(bullet(page, PHONE)).toHaveAttribute('title', /\nCaptured on the phone, then edited by you\.$/)
    await expect(bullet(page, TYPED)).not.toHaveAttribute('title', /Written|Captured|Pasted/)
  } finally {
    await ws.close()
  }
})

test('text pasted from outside marks each row it alone wrote as pasted, and a search by Origin finds them', async () => {
  const ws = await launchWith(SOURCE)
  const { app, page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // One line into an empty row: the row is the paste's.
    await newRow(page)
    await paste(app, page, 'From a web page')
    // One line into your own text: the row stays yours.
    await page.locator('.block-editor-input', { hasText: /^Typed here$/ }).last().click()
    await page.keyboard.press('End')
    await paste(app, page, ' and pasted')
    // Lines that split an empty row: each row is the paste's.
    await newRow(page)
    await paste(app, page, 'first line\nsecond line\nthird line')
    // Rows with depth, landing in an empty row's place.
    await newRow(page)
    await paste(app, page, 'a parent\n  its child')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

    const expected: Record<string, string | null> = {
      'From a web page': 'pasted',
      'Typed here and pasted': null,
      'first line': 'pasted',
      'second line': 'pasted',
      'third line': 'pasted',
      'a parent': 'pasted',
      'its child': 'pasted',
    }
    await expect.poll(() => Object.fromEntries(Object.keys(expected).map((t) => [t, originIn(ws.dir, t)])), { timeout: 10_000 }).toEqual(expected)

    // The search for pasted rows lists them, as your Pasted search did not.
    await page.locator('.outline-item', { has: page.locator('.block-editor-input', { hasText: /^Pasted$/ }) }).first().locator('.outline-item-toggle').first().click()
    await expect
      .poll(() => results(page, 'Pasted'))
      .toEqual(['From a web page', 'a parent', 'first line', 'its child', 'second line', 'third line'])
    await expect(bullet(page, TYPED)).not.toHaveAttribute('title', /Pasted/)
  } finally {
    await ws.close()
  }
})

test('the undo of a paste that filled an empty row takes its origin with its text, and the redo brings both back', async () => {
  const ws = await launchWith(SOURCE)
  const { app, page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await newRow(page)
    await paste(app, page, 'From a web page')
    const made = page.locator('.block-editor-input', { hasText: /^From a web page$/ })
    await expect.poll(() => originIn(ws.dir, 'From a web page'), { timeout: 10_000 }).toBe('pasted')

    await page.keyboard.press('ControlOrMeta+z')
    await expect(made).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(made).toHaveCount(1)
    await expect.poll(() => originIn(ws.dir, 'From a web page'), { timeout: 10_000 }).toBe('pasted')

    // Undone again, the row is empty and yours: what you type in it is marked nothing.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(made).toHaveCount(0)
    // The emptied row is Home's last.
    await page.locator('.outline-item-row .block-editor-input').last().click()
    await page.keyboard.type('Typed after')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await expect.poll(() => originIn(ws.dir, 'Typed after'), { timeout: 10_000 }).toBe(null)
  } finally {
    await ws.close()
  }
})

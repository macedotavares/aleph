// One Enter at the end of a long page opened from a link, and a phrase typed
// at once, make one row holding the whole phrase, with the caret in it. On a
// page of 1,200 rows the phrase came out split in two rows, "made" and
// " at the end" (2026-11-22, the planning of EA15b part 5b): the rows near
// the end were mounted again while Enter's call was in flight, and the focus
// keeper started a second row. Since part 5b such a page holds a window of
// 500 rows. The spec walks a page opened at 1,200 rows, one grown past 500
// by a paste (held whole) and one grown by an edit outside Aleph (read again
// by window).
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { fileHolding, gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-10-27 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const rowId = (i: number) => `e1a20000-0000-4000-a000-${String(i).padStart(12, '0')}`
const LONG = 'e1a20000-0000-4000-b000-000000000001'
const ROOT = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}`
const HOME = `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`
const N = 1_200
const PHRASE = 'made at the end'

const rowsOf = (from: number, to: number, stars: string) => {
  let out = ''
  for (let i = from; i <= to; i++) out += `${stars} Row ${i}\n${drawer(rowId(i))}`
  return out
}
const page0 = (rows: number) =>
  ROOT + HOME + `*** See [[id:${LONG}][The long page]]\n${drawer(rowId(0))}` + `*** The long page\n${drawer(LONG)}` + rowsOf(1, rows, '****')

const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const editor = (page: Page, text: string) => main(page).locator('.block-editor-input', { hasText: new RegExp(`^${text}$`) })

/** The rows' texts after the page's last row, and the text the caret is in. */
async function afterLast(page: Page) {
  return page.evaluate((last) => {
    // The page's own outline: the one holding its last row.
    const row = [...document.querySelectorAll('.app-main:not(.app-main--side) .block-editor-input')].find((e) => e.textContent === last)
    const outline = row?.closest('.outliner')
    if (!outline) return { after: null, caret: document.activeElement?.textContent ?? null }
    // Its rows, the references to it at its foot left out.
    const texts = [...outline.querySelectorAll('.block-editor-input')]
      .filter((e) => e.closest('.references-section') === null)
      .map((e) => e.textContent ?? '')
    const at = texts.lastIndexOf(last)
    return { after: at < 0 ? null : texts.slice(at + 1), caret: document.activeElement?.textContent ?? null }
  }, `Row ${N}`)
}

async function openFromLink(page: Page) {
  await page.locator('.inline-link', { hasText: 'The long page' }).click()
  await expect(main(page).locator('.hoist-title')).toHaveText(['The long page'])
  await expect(editor(page, 'Row 1')).toBeVisible()
}

/** The list scrolled to its end, read as the view moves, and the caret at the end of `text`'s row. */
async function caretAtEndOf(page: Page, text: string) {
  const row = editor(page, text)
  await expect
    .poll(async () => {
      await main(page).evaluate((el) => { el.scrollTo({ top: el.scrollHeight }) })
      return row.isVisible()
    }, { timeout: 20_000 })
    .toBe(true)
  const box = present(await row.boundingBox())
  await row.click({ position: { x: box.width - 2, y: box.height / 2 } })
  await expect(row).toBeFocused()
}

async function enterAndType(page: Page) {
  await caretAtEndOf(page, `Row ${N}`)
  await page.keyboard.press('Enter')
  await page.keyboard.type(PHRASE)
  await expect.poll(() => afterLast(page)).toEqual({ after: [PHRASE], caret: PHRASE })
}

const START = 300

test('a page of 1,200 rows opened from a link: Enter at its end and a phrase typed at once make one row', async () => {
  const ws = await launchWith(page0(N))
  try {
    await gotoSection(ws.page, 'Notebook')
    await openFromLink(ws.page)
    await enterAndType(ws.page)
  } finally {
    await ws.close()
  }
})

test('a page grown past 500 rows by a paste while it is open: Enter at its end and a phrase typed at once make one row', async () => {
  const ws = await launchWith(page0(START))
  try {
    const { page, app } = ws
    await gotoSection(page, 'Notebook')
    await openFromLink(page)
    await caretAtEndOf(page, `Row ${START}`)
    await page.keyboard.press('Enter')
    await expect(main(page).locator('.block-editor-input:focus')).toHaveText('')
    const lines = Array.from({ length: N - START }, (_, i) => `Row ${START + i + 1}`).join('\n')
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), lines)
    await page.keyboard.press('ControlOrMeta+v')
    await enterAndType(page)
  } finally {
    await ws.close()
  }
})

test('a page grown past 500 rows by an edit outside Aleph while it is open: Enter at its end and a phrase typed at once make one row', async () => {
  const ws = await launchWith(page0(START))
  try {
    const { page } = ws
    await gotoSection(page, 'Notebook')
    await openFromLink(page)
    // The watch reloads the file with the page open.
    const file = fileHolding(ws.dir, rowId(START))
    const text = readFileSync(file, 'utf8')
    const at = text.indexOf(`:ID: ${rowId(START)}\n`)
    const end = text.indexOf(':END:\n', at) + ':END:\n'.length
    const stars = present(present(/^(\*+) Row /m.exec(text))[1])
    writeFileSync(file, text.slice(0, end) + rowsOf(START + 1, N, stars) + text.slice(end), 'utf8')
    await enterAndType(page)
  } finally {
    await ws.close()
  }
})

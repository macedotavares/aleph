// Where the budgets' steps put the caret and how they wait for it to arrive,
// kept in a file of their own so `gestures.spec.ts` stays under its size
// ceiling. A key pressed before the caret reaches the row it means can act on
// another row (between an Enter and its new row, `lib/enter-hold.ts`), so a
// step's set-up waits for each key's row before the next key.

import type { Page } from 'playwright'

/**
 * The caret at the end of a row in the main outline: the `index`th of the
 * plain rows on screen (-1 the last), plain so the click lands on text, never
 * on a link or a chip that would open something.
 */
export async function clickRow(page: Page, index: number): Promise<void> {
  // A page opened after a heavy one can take seconds to show its rows at the larger sizes.
  const deadline = Date.now() + 20_000
  let box = await plainRow(page, index)
  while (box === null && Date.now() < deadline) {
    await page.waitForTimeout(250)
    box = await plainRow(page, index)
  }
  if (box === null) throw new Error('no plain row on screen')
  await page.mouse.click(box.x, box.y)
  await page.evaluate(() => {
    const inPage = <T>(v: T | null | undefined): T => {
      if (v === null || v === undefined) throw new Error('expected a value')
      return v
    }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

/** Where to click the `index`th plain row on screen, or null while there is none. */
function plainRow(page: Page, index: number): Promise<{ x: number; y: number } | null> {
  return page.evaluate((i) => {
    const editors = [...document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id] .block-editor-input[contenteditable="true"]')].filter(
      (e) => {
        const r = e.getBoundingClientRect()
        const onScreen = r.width > 0 && r.height > 0 && r.left > 260 && r.top > 60 && r.bottom < window.innerHeight - 20
        // The page's own rows: a reference below them edits its block, but Enter and Tab don't apply there.
        const own = e.closest('.references-section, .property-table') === null
        return onScreen && own && e.children.length === 0 && e.textContent.trim().length > 3
      },
    )
    const e = i < 0 ? editors.at(i) : editors[i]
    if (e === undefined) return null
    const r = e.getBoundingClientRect()
    return { x: r.left + 3, y: r.top + r.height / 2 }
  }, index)
}

/** Until the caret's row reads exactly `text`: a paste lands after its key, and a key pressed before then lands first. */
export async function caretReads(page: Page, text: string): Promise<void> {
  await page.waitForFunction(
    (t) => document.activeElement?.classList.contains('block-editor-input') === true && document.activeElement.textContent === t,
    text,
    { timeout: 60_000 },
  )
}

/** Until the caret is in an empty row that a Tab put under the row reading exactly `parent`. */
export async function caretUnder(page: Page, parent: string): Promise<void> {
  await page.waitForFunction(
    (p) => {
      const el = document.activeElement
      if (el?.classList.contains('block-editor-input') !== true || el.textContent !== '') return false
      const under = el.closest('.outline-item-row')?.getAttribute('data-parent-block-id')
      if (under === null || under === undefined) return false
      const rows = Array.from(document.querySelectorAll('.app-main .outline-item-row[data-row-block-id]'))
      return rows.some((row) => row.getAttribute('data-row-block-id') === under && row.querySelector('.block-editor-input')?.textContent === p)
    },
    parent,
    { timeout: 60_000 },
  )
}

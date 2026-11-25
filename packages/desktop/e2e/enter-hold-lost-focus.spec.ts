// Enter, and a phrase typed at once while the caret is on its way to the new
// row, make one row holding the whole phrase, even when focus falls to the
// page in that wait. On a long page the row being left was mounted again
// before the caret arrived (2026-11-24): focus fell to the page, and the
// focus keeper turned the next letter into a second row at the page's end,
// splitting the phrase. Nothing on main mounts the row again in that wait,
// so the case is built: the row being left loses focus right after Enter,
// and the new row's caret waits until part of the phrase has been typed.
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-27 Tue 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const rowId = (i: number) => `e1a30000-0000-4000-a000-${String(i).padStart(12, '0')}`
const ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  [1, 2, 3].map((i) => `*** Row ${i}\n${drawer(rowId(i))}`).join('')

const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const rows = (page: Page) => main(page).locator('.outline-item-row[data-placement-id] .block-editor-input')

/**
 * From now on, a row editor other than `leftId`'s takes focus and its caret
 * only once `__releaseFocus()` runs; Enter takes focus from the row being
 * left, so it falls to the page.
 */
async function holdNewRowsFocus(page: Page, leftId: string) {
  await page.evaluate((left) => {
    const queue: Array<() => void> = []
    const held = new Set<Element>()
    const holds = (el: Element) => {
      const ed = el.closest<HTMLElement>('[contenteditable="true"][data-block-id]')
      return ed !== null && ed.dataset.blockId !== left
    }
    const within = (node: Node | null) => {
      const el = node instanceof Element ? node : node?.parentElement ?? null
      return el !== null && [...held].some((h) => h.contains(el))
    }
    const focus = HTMLElement.prototype.focus
    HTMLElement.prototype.focus = function (this: HTMLElement, opts?: FocusOptions) {
      if (holds(this)) {
        held.add(this)
        queue.push(() => focus.call(this, opts))
        return
      }
      focus.call(this, opts)
    }
    const addRange = Selection.prototype.addRange
    Selection.prototype.addRange = function (this: Selection, range: Range) {
      if (within(range.startContainer)) {
        queue.push(() => addRange.call(this, range))
        return
      }
      addRange.call(this, range)
    }
    const w = window as unknown as { __releaseFocus: () => void }
    w.__releaseFocus = () => {
      HTMLElement.prototype.focus = focus
      Selection.prototype.addRange = addRange
      for (const run of queue.splice(0)) run()
    }
    const onEnter = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return
      window.removeEventListener('keydown', onEnter)
      // After Enter's own handler: the row being left drops focus, as a
      // mount of it again would.
      queueMicrotask(() => (document.activeElement as HTMLElement | null)?.blur())
    }
    window.addEventListener('keydown', onEnter)
  }, leftId)
}

test('Enter and a phrase typed while focus is on the page make one row holding the phrase, with the caret in it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    await expect(rows(page)).toHaveText(['Row 1', 'Row 2', 'Row 3'])
    const row1 = rows(page).first()
    const box = (await row1.boundingBox())!
    await row1.click({ position: { x: box.width - 2, y: box.height / 2 } })
    await expect(row1).toBeFocused()
    await holdNewRowsFocus(page, rowId(1))

    await page.keyboard.press('Enter')
    await page.keyboard.type('made at')
    // The construction held: the new row had no caret while the first
    // part was typed.
    expect(await page.evaluate(() => document.activeElement?.textContent ?? null)).not.toBe('made at')
    await page.evaluate(() => (window as unknown as { __releaseFocus: () => void }).__releaseFocus())
    await page.keyboard.type(' the end')

    await expect(rows(page)).toHaveText(['Row 1', 'made at the end', 'Row 2', 'Row 3'])
    await expect(main(page).locator('.block-editor-input:focus')).toHaveText('made at the end')
  } finally {
    await ws.close()
  }
})

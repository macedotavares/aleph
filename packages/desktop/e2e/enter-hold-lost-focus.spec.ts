// Enter, and a phrase typed at once while the caret is on its way to the new
// row, make one row holding the whole phrase, even when focus falls to the
// page in that wait. On a long page the row being left was mounted again
// before the caret arrived (2026-11-24): focus fell to the page, and the
// focus keeper turned the next letter into a second row at the page's end,
// splitting the phrase. Nothing on main mounts the row again in that wait,
// so the case is built: the row being left loses focus right after Enter,
// and the new row's caret waits until part of the phrase has been typed.
//
// The focus keeper can bring the caret back before the new row takes it: 60
// ms after focus fell, it puts it at the end of the row being left's editor
// mounted again (`useFocusKeeper`). The second case builds that too: the
// row being left's editor is swapped for a copy right after Enter, as a mount
// of it again would, and the keeper puts the caret in the copy.
//
// A paste in that wait lands in the new row too (backlog #2247). The hold
// listened for typing only, and a row's paste goes through the editor's own
// `paste` handler, which comes before any `beforeinput`: the paste's first
// line joined the row the Enter left, the new row stayed empty, and the other
// lines stood after it (found by the budgets' set-up, which pressed Enter and
// Cmd+V with no wait between them). Its cases open a long page, so the wait
// spans a frame or more; the second makes it certain, the row being left
// keeping focus until the new row takes it.
import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { present } from '@aleph/shared'
import { drawer } from '../test-support/org-headings.js'
import type { ElectronApplication } from 'playwright'

const rowId = (i: number) => `e1a30000-0000-4000-a000-${String(i).padStart(12, '0')}`
const ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  [1, 2, 3].map((i) => `*** Row ${i}\n${drawer(rowId(i))}`).join('')

// A long page for the paste: "Shop" and 300 rows after it.
const shopId = (i: number) => `e2a47000-0000-4000-a000-${String(i).padStart(12, '0')}`
const LONG_ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** Shop\n${drawer(shopId(0))}` +
  Array.from({ length: 300 }, (_, i) => `*** Row ${i + 1}\n${drawer(shopId(i + 1))}`).join('')

const main = (page: Page) => page.locator('.app-main:not(.app-main--side)')
const rows = (page: Page) => main(page).locator('.outline-item-row[data-placement-id] .block-editor-input')

/**
 * From now on, a row editor other than `leftId`'s takes focus and its caret
 * only once `__releaseFocus()` runs; Enter takes focus from the row being
 * left, so it falls to the page, unless `away` is `stay`.
 */
async function holdNewRowsFocus(page: Page, leftId: string, away: 'blur' | 'remount' | 'stay' = 'blur') {
  await page.evaluate(({ left, away }) => {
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
        queue.push(() => { focus.call(this, opts) })
        return
      }
      focus.call(this, opts)
    }
    const addRange = Selection.prototype.addRange
    Selection.prototype.addRange = function (this: Selection, range: Range) {
      if (within(range.startContainer)) {
        queue.push(() => { addRange.call(this, range) })
        return
      }
      addRange.call(this, range)
    }
    const w = window as unknown as { __releaseFocus: () => void; __mountedAgain: HTMLElement | null; __putBack: () => void }
    w.__mountedAgain = null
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
      queueMicrotask(() => {
        const el = document.activeElement as HTMLElement | null
        if (el === null || away === 'blur') { el?.blur(); return }
        // Its editor swapped for a copy: the editor the row would mount
        // again. React keeps the first, put back before the new row's caret.
        const copy = el.cloneNode(true) as HTMLElement
        el.replaceWith(copy)
        w.__mountedAgain = copy
        w.__putBack = () => { copy.replaceWith(el) }
      })
    }
    if (away !== 'stay') window.addEventListener('keydown', onEnter)
  }, { left: leftId, away })
}

test('Enter and a phrase typed while focus is on the page make one row holding the phrase, with the caret in it', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(rows(page)).toHaveText(['Row 1', 'Row 2', 'Row 3'])
    const row1 = rows(page).first()
    const box = present(await row1.boundingBox())
    await row1.click({ position: { x: box.width - 2, y: box.height / 2 } })
    await expect(row1).toBeFocused()
    await holdNewRowsFocus(page, rowId(1))

    await page.keyboard.press('Enter')
    await page.keyboard.type('made at')
    // The construction held: the new row had no caret while the first
    // part was typed.
    expect(await page.evaluate(() => document.activeElement?.textContent ?? null)).not.toBe('made at')
    await page.evaluate(() => { (window as unknown as { __releaseFocus: () => void }).__releaseFocus() })
    await page.keyboard.type(' the end')

    await expect(rows(page)).toHaveText(['Row 1', 'made at the end', 'Row 2', 'Row 3'])
    await expect(main(page).locator('.block-editor-input:focus')).toHaveText('made at the end')
  } finally {
    await ws.close()
  }
})

test('Enter and a phrase typed partly after the focus keeper put the caret in the row being left mounted again make one row holding the phrase', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await expect(rows(page)).toHaveText(['Row 1', 'Row 2', 'Row 3'])
    const row1 = rows(page).first()
    const box = present(await row1.boundingBox())
    await row1.click({ position: { x: box.width - 2, y: box.height / 2 } })
    await expect(row1).toBeFocused()
    await holdNewRowsFocus(page, rowId(1), 'remount')

    await page.keyboard.press('Enter')
    await page.keyboard.type('made')
    // The keeper's restore, 60 ms after focus fell: the caret is in the row
    // being left's editor mounted again.
    await expect
      .poll(() => page.evaluate(() => {
        const w = window as unknown as { __mountedAgain: HTMLElement | null }
        return w.__mountedAgain !== null && document.activeElement === w.__mountedAgain
      }))
      .toBe(true)
    await page.keyboard.type(' at')
    // Nothing typed reached the row being left.
    expect(await page.evaluate(() => (window as unknown as { __mountedAgain: HTMLElement }).__mountedAgain.textContent)).toBe('Row 1')
    await page.evaluate(() => {
      const w = window as unknown as { __putBack: () => void; __releaseFocus: () => void }
      w.__putBack()
      w.__releaseFocus()
    })
    await page.keyboard.type(' the end')

    await expect(rows(page)).toHaveText(['Row 1', 'made at the end', 'Row 2', 'Row 3'])
    await expect(main(page).locator('.block-editor-input:focus')).toHaveText('made at the end')
  } finally {
    await ws.close()
  }
})

const firstRows = (page: Page, n: number) =>
  rows(page).evaluateAll((els, n) => els.slice(0, n).map((el) => el.textContent.replace(/[\u200b\ufeff]/gu, '')), n)

/** Opens the long page with the caret at the end of "Shop", and the clipboard holding three numbers. */
async function caretAtShop(page: Page, app: ElectronApplication) {
  await gotoSection(page, 'Notebook')
  const shop = rows(page).first()
  await expect(shop).toHaveText('Shop')
  const box = present(await shop.boundingBox())
  await shop.click({ position: { x: box.width - 2, y: box.height / 2 } })
  await expect(shop).toBeFocused()
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), '12.40\n8.15\n23.00')
}

test('Enter and Cmd+V pressed at once on a long page paste into the new row, and the row the Enter left keeps its text', async () => {
  const ws = await launchWith(LONG_ORG)
  const { page } = ws
  try {
    await caretAtShop(page, ws.app)
    await page.keyboard.type('ping')
    await page.keyboard.press('Enter')
    await page.keyboard.press('ControlOrMeta+v')

    // The row the Enter left keeps exactly its text, the paste's lines are
    // the new row and the rows after it, and no empty row is left behind.
    await expect.poll(() => firstRows(page, 5)).toEqual(['Shopping', '12.40', '8.15', '23.00', 'Row 1'])
  } finally {
    await ws.close()
  }
})

test('a paste pressed while the new row is still on its way to the caret lands in the new row, after the letters typed before it', async () => {
  const ws = await launchWith(LONG_ORG)
  const { page } = ws
  try {
    await caretAtShop(page, ws.app)
    await page.keyboard.type('ping')
    await holdNewRowsFocus(page, shopId(0), 'stay')

    await page.keyboard.press('Enter')
    await page.keyboard.type('Total ')
    await page.keyboard.press('ControlOrMeta+v')
    // The construction held: the caret was still in the row being left.
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.blockId ?? null)).toBe(shopId(0))
    await page.evaluate(() => { (window as Window & { __releaseFocus?: () => void }).__releaseFocus?.() })

    await expect.poll(() => firstRows(page, 5)).toEqual(['Shopping', 'Total 12.40', '8.15', '23.00', 'Row 1'])
  } finally {
    await ws.close()
  }
})

/** The headings of the workspace's files from `from` on, as `level text`: where each row stands in the file. */
async function headingsFrom(dir: string, from: string, n: number): Promise<string[]> {
  const lines = workspaceText(dir).split('\n').filter((l) => /^\*+ /u.test(l))
  const at = lines.findIndex((l) => l.replace(/^\*+ /u, '') === from)
  return at === -1 ? [] : lines.slice(at, at + n)
}

/** The construction held, the caret still in "Shopping" after the keys; then the new row takes it. */
async function releaseFromShop(page: Page) {
  expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.blockId ?? null)).toBe(shopId(0))
  await page.evaluate(() => { (window as Window & { __releaseFocus?: () => void }).__releaseFocus?.() })
}

// A Tab in that wait moves the new row (backlog #2273). The Enter at the key
// leaves the row being left free for its next key, and the hold took typed
// letters, Enters and pastes, but not Tab: the Tab moved the row the Enter
// left in under the row above it, and the new row stayed where it was.
test('Enter, Tab and a word typed before the caret reaches the new row indent the new row holding the word, and the row the Enter left stays where it was', async () => {
  const ws = await launchWith(LONG_ORG)
  const { page } = ws
  try {
    await caretAtShop(page, ws.app)
    await page.keyboard.type('ping')
    await holdNewRowsFocus(page, shopId(0), 'stay')

    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Milk')
    await releaseFromShop(page)
    // The word lands once the moved row has the caret, well before the hold's 2 s limit.
    await expect(main(page).locator('.block-editor-input:focus')).toHaveText('Milk', { timeout: 1000 })

    await expect.poll(() => headingsFrom(ws.dir, 'Shopping', 3), { timeout: 10_000 }).toEqual(['*** Shopping', '**** Milk', '*** Row 1'])
  } finally {
    await ws.close()
  }
})

test('Enter, Tab and Cmd+V pressed before the caret reaches the new row paste into the new row, indented under the row the Enter left', async () => {
  const ws = await launchWith(LONG_ORG)
  const { page } = ws
  try {
    await caretAtShop(page, ws.app)
    await page.keyboard.type('ping')
    await holdNewRowsFocus(page, shopId(0), 'stay')

    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('ControlOrMeta+v')
    await releaseFromShop(page)

    await expect
      .poll(() => headingsFrom(ws.dir, 'Shopping', 5), { timeout: 10_000 })
      .toEqual(['*** Shopping', '**** 12.40', '**** 8.15', '**** 23.00', '*** Row 1'])
  } finally {
    await ws.close()
  }
})

const breadId = 'e2a47000-0000-4000-a000-000000000999'
const NESTED_ORG =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
  `*** Shop\n${drawer(shopId(0))}` +
  `**** Bread\n${drawer(breadId)}` +
  `*** Row 1\n${drawer(shopId(1))}`

test('a Shift+Tab pressed while the new row is still on its way to the caret outdents the new row, and the row the Enter left stays where it was', async () => {
  const ws = await launchWith(NESTED_ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // "Shop" opens on its rows.
    const shop = rows(page).first()
    await shop.click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    const bread = rows(page).nth(1)
    await expect(bread).toHaveText('Bread')
    const box = present(await bread.boundingBox())
    await bread.click({ position: { x: box.width - 2, y: box.height / 2 } })
    await expect(bread).toBeFocused()
    await holdNewRowsFocus(page, breadId, 'stay')

    await page.keyboard.press('Enter')
    await page.keyboard.press('Shift+Tab')
    // The construction held: the caret was still in the row being left.
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.blockId ?? null)).toBe(breadId)
    await page.evaluate(() => { (window as Window & { __releaseFocus?: () => void }).__releaseFocus?.() })
    await page.keyboard.type('Jam')

    await expect.poll(() => headingsFrom(ws.dir, 'Shop', 4), { timeout: 10_000 }).toEqual(['*** Shop', '**** Bread', '*** Jam', '*** Row 1'])
  } finally {
    await ws.close()
  }
})

/** How many rows of the workspace's files read `text`. */
function rowsReading(dir: string, text: string): number {
  return workspaceText(dir).split('\n').filter((l) => l.replace(/^\*+ /u, '') === text && l.startsWith('*')).length
}

// A paste pressed while focus has fallen to the page in that wait lands in
// the new row too (backlog #2274). The canvas's own paste listener on the
// window, which pastes at the end of the page when nothing has focus, took it
// before the hold's listener on the document.
test('a paste pressed while focus has fallen to the page in the wait lands in the new row, and nothing reaches the end of the page', async () => {
  const ws = await launchWith(LONG_ORG)
  const { page } = ws
  try {
    await caretAtShop(page, ws.app)
    await page.keyboard.type('ping')
    await holdNewRowsFocus(page, shopId(0), 'remount')
    await page.evaluate(() => {
      window.addEventListener('paste', (e) => {
        (window as Window & { __pasteOn?: string }).__pasteOn = (e.target as Element).tagName
      }, { capture: true, once: true })
    })

    await page.keyboard.press('Enter')
    await page.keyboard.press('ControlOrMeta+v')
    // The construction held: the paste came while focus was on the page.
    expect(await page.evaluate(() => (window as Window & { __pasteOn?: string }).__pasteOn)).toBe('BODY')
    await page.evaluate(() => {
      const w = window as Window & { __putBack?: () => void; __releaseFocus?: () => void }
      w.__putBack?.()
      w.__releaseFocus?.()
    })

    await expect.poll(() => firstRows(page, 5)).toEqual(['Shopping', '12.40', '8.15', '23.00', 'Row 1'])
    await expect.poll(() => headingsFrom(ws.dir, 'Shopping', 5), { timeout: 10_000 }).toEqual(['*** Shopping', '*** 12.40', '*** 8.15', '*** 23.00', '*** Row 1'])
    expect(rowsReading(ws.dir, '23.00')).toBe(1)
    expect(await headingsFrom(ws.dir, 'Row 300', 2)).not.toContain('*** 12.40')
  } finally {
    await ws.close()
  }
})

test('a paste with focus on the page and no Enter on its way still lands at the end of the page', async () => {
  const ws = await launchWith(LONG_ORG)
  const { page } = ws
  try {
    await caretAtShop(page, ws.app)
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur() })
    await page.keyboard.press('ControlOrMeta+v')

    await expect.poll(() => headingsFrom(ws.dir, 'Row 300', 4), { timeout: 10_000 }).toEqual(['*** Row 300', '*** 12.40', '*** 8.15', '*** 23.00'])
    expect(await headingsFrom(ws.dir, 'Shop', 2)).toEqual(['*** Shop', '*** Row 1'])
  } finally {
    await ws.close()
  }
})

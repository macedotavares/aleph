// A wrapper moved into another node, then emptied by a move (backlog
// #2286). The wrapper (a mention with a row Tabbed under it) was filed in the
// Library on its own move, as a node made with @, and kept a heading there
// and a link line in its new place once its last row left. Nothing turned it
// back into a clone of its node: its Library row stood glowing as a pill and
// answered no click until the caret left its row elsewhere. Now the Library
// files no wrapper, and the move that empties one turns it back into a clone
// of its node where it stands, one undo step with the move. Moved with its
// row, the wrapper keeps it (#2307): the row goes under it, and the row
// dragged out on its own is what empties it.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { withoutPropertyDrawers } from '../test-support/org-text.js'
import { drawer } from '../test-support/org-headings.js'

const ROOT = '00000000-0000-0000-0000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const LANTERN = 'we228600-0000-4000-a000-000000000001'
const NOTES = 'we228600-0000-4000-a000-000000000002'
const SHELF = 'we228600-0000-4000-a000-000000000003'

const SOURCE = `* Root
${drawer(ROOT)}** Home
${drawer(HOME)}*** Lantern
${drawer(LANTERN)}**** brass, oil
*** Notes
${drawer(NOTES)}*** Shelf
${drawer(SHELF)}**** a row on the shelf
** Library
${drawer(LIBRARY)}`

const org = (dir: string) => withoutPropertyDrawers(workspaceText(dir))
const section = (text: string, from: string, to: string) => text.slice(text.indexOf(from), to === '' ? undefined : text.indexOf(to))
const bar = (page: Page) => page.locator('.main-titlebar .titlebar-tab')
const tab = (page: Page, title: string) => bar(page).filter({ has: page.locator('.titlebar-tab-title', { hasText: new RegExp(`^${title}$`) }) })
const front = (page: Page) => page.locator('.main-titlebar .titlebar-tab.is-active .titlebar-tab-title')
const under = (page: Page, parentId: string) => page.locator(`.outline-item-row[data-row-key][data-parent-block-id="${parentId}"]`)
const rowIn = (page: Page, parentId: string, text: string) =>
  under(page, parentId)
    .filter({ has: page.locator('.block-editor-input, .clone-pill', { hasText: new RegExp(`^${text}\u200b?$`) }) })
    .first()

const centre = async (el: Locator) => {
  const box = present(await el.boundingBox())
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Presses the row's bullet and carries it over `onto`, the button still down. */
async function carry(page: Page, row: Locator, onto: Locator): Promise<void> {
  const bullet = row.locator('.outline-item-bullet').first()
  // A page fading in after a tab switch takes the press itself: wait for the bullet to take it.
  await expect
    .poll(async () => {
      const at = await centre(bullet)
      return page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.outline-item-bullet') != null, at)
    })
    .toBe(true)
  const from = await centre(bullet)
  const to = await centre(onto)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
}

/** Puts the caret at the end of the focused editor's text. */
async function caretToEnd(page: Page) {
  await page.evaluate(() => {
    const el = document.activeElement
    if (el === null) return
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  })
}

test('a wrapper moved into another node and emptied there leaves no Library row, and its row there is a clone that takes a click', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')

    // Under Notes, a row holding the mention alone; Enter leaves it a clone.
    await rowIn(page, HOME, 'Notes').locator('.block-editor-input').click()
    await caretToEnd(page)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.press('Tab')
    await page.waitForTimeout(400)
    await page.keyboard.type('@Lant', { delay: 40 })
    await expect(page.locator('.mention-autocomplete-item--selected')).toContainText('Lantern')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    await page.keyboard.press('Enter')
    await expect(rowIn(page, NOTES, 'Lantern').locator('.clone-pill')).toBeVisible()

    // Tab a row under the clone: the mention becomes a wrapper holding it.
    await page.keyboard.press('Tab')
    await page.keyboard.type('lit at dusk', { delay: 20 })
    await expect.poll(() => org(ws.dir)).toContain(`**** [[id:${LANTERN}][Lantern]]\n***** lit at dusk\n`)

    // Shelf and Notes in tabs behind, the Notebook in front again.
    for (const title of ['Shelf', 'Notes']) {
      await rowIn(page, HOME, title).click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'Open in new tab' }).click()
      await expect(front(page)).toHaveText(title)
      await tab(page, 'Notebook').locator('.titlebar-tab-title').click()
      await expect(front(page)).toHaveText('Notebook')
    }

    // The wrapper and its row selected, then dropped on Shelf's tab: the row goes under it.
    const child = page.locator('.outline-item-row[data-row-key]', { has: page.locator('.block-editor-input', { hasText: /^lit at dusk$/ }) }).first()
    await child.locator('.block-editor-input').click()
    // Shift+↑ past the start of its text selects the row, and one more its wrapper.
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp')
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(2)
    await carry(page, child, tab(page, 'Shelf'))
    await page.mouse.up()

    const wrapped = `*** Shelf\n**** a row on the shelf\n**** [[id:${LANTERN}][Lantern]]\n***** lit at dusk\n`
    await expect.poll(() => section(org(ws.dir), '*** Shelf', '** Library')).toBe(wrapped)

    // In Shelf, the row alone dragged out of the wrapper, back onto the tab of Notes: the wrapper empties.
    await tab(page, 'Shelf').locator('.titlebar-tab-title').click()
    await expect(front(page)).toHaveText('Shelf')
    await expect(child).toBeVisible()
    await carry(page, child, tab(page, 'Notes'))
    await page.mouse.up()

    // Shelf holds a placement of Lantern, a row made with @; no wrapper, and
    // nothing in the Library.
    await expect.poll(() => section(org(ws.dir), '*** Shelf', '** Library')).toBe(`*** Shelf\n**** a row on the shelf\n**** [[ref:${LANTERN}][Lantern]]\n`)
    expect(section(org(ws.dir), '*** Notes', '*** Shelf')).toBe('*** Notes\n**** lit at dusk\n')
    // Lantern, in two places now, is filed in the Library as itself, with no
    // heading holding a link to it beside.
    const library = section(org(ws.dir), '** Library', '** Calendar')
    expect(library).toBe('** Library\n*** Lantern\n**** brass, oil\n')

    // The Library draws no row holding a link to Lantern; Lantern's own row
    // takes the caret at a click, and a double-click on its bullet zooms in.
    await tab(page, 'Notebook').locator('.titlebar-tab-title').click()
    await gotoSection(page, 'Library')
    const own = rowIn(page, LIBRARY, 'Lantern')
    await expect(own).toBeVisible()
    await expect(under(page, LIBRARY).filter({ has: page.locator(`.inline-link[data-link-id="${LANTERN}"]`) })).toHaveCount(0)
    await expect(under(page, LIBRARY).filter({ has: page.locator('.clone-pill', { hasText: /^Lantern/ }) })).toHaveCount(0)
    await own.locator('.block-editor-input').click()
    await expect(own.locator('.block-editor-input')).toBeFocused()
    await page.keyboard.press('Escape')
    await own.locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Lantern')

    // In Shelf the row is a clone of Lantern, and a click selects its pill.
    await tab(page, 'Shelf').locator('.titlebar-tab-title').click()
    await expect(front(page)).toHaveText('Shelf')
    const clone = rowIn(page, SHELF, 'Lantern')
    await expect(clone.locator('.clone-pill')).toBeVisible()
    await clone.locator('.clone-pill').click()
    await expect(clone.locator('.clone-pill[data-selected="true"]')).toBeVisible()

    // One undo gives the wrapper its row back, and one more takes both back under Notes.
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => section(org(ws.dir), '*** Shelf', '** Library')).toBe(wrapped)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => section(org(ws.dir), '*** Notes', '*** Shelf')).toBe(`*** Notes\n**** [[id:${LANTERN}][Lantern]]\n***** lit at dusk\n`)
  } finally {
    await ws.close()
  }
})

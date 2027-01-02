// View… in writing mode (backlog #2142): the palette's entry, with the caret in
// a page's title, opens the page's View options in line under the title as it
// does outside the mode (design-system D147), and the mode stays on. A day's
// title takes no caret, so its way in is the title's menu. The card keeps its
// full ink and its layout, the writing line stays where it is, and Escape or a
// press elsewhere closes it, the caret back where it was.

import { expect, test, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { gotoSection, launchOn, launchWith, workspaceText } from './workspace.js'
import { PAGE } from './line-frames.js'
import { MODE, runAction, writeFrom } from './typewriter-pages.js'
import { editorWithText } from './rows.js'
import { CALENDAR_NOW, datetree } from './calendar-days.js'
import { drawer } from '../test-support/org-headings.js'
import { choose } from './dropdowns.js'

const id = (n: number) => `wm214200-0000-4000-a000-${String(n).padStart(12, '0')}`
const LOG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour log
${drawer(id(0))}**** Splice the line
${drawer(id(1))}**** Bail the skiff
${drawer(id(2))}**** Mend the net
${drawer(id(3))}`

const CARD = `${PAGE} .page-view-options .view-panel`
const SORT = `${CARD} [aria-label="Sort by"]`
const TITLE = `${PAGE} .hoist-title`
const ROW_TEXT = `${PAGE} .outline-item-row .block-editor-input`

type Places = Awaited<ReturnType<typeof places>>

/** The same texts in the same order, the title and each row within a pixel of where they stood. */
async function standsAs(page: Page, title: string, before: Places): Promise<void> {
  await expect
    .poll(async () => {
      const now = await places(page, title)
      const moved = [now.title - before.title, ...now.rows.map((r, i) => r.top - (before.rows[i]?.top ?? NaN))]
      return { texts: now.rows.map((r) => r.text), moved: moved.filter((d) => !(Math.abs(d) <= 1)) }
    })
    .toEqual({ texts: before.rows.map((r) => r.text), moved: [] })
}

/** Each row's text and top, in the page's order, and the title's top. */
async function places(page: Page, title: string) {
  return page.evaluate(
    ([rowSelector, titleSelector]) => ({
      title: Math.round(document.querySelector(titleSelector)?.getBoundingClientRect().top ?? NaN),
      rows: [...document.querySelectorAll(rowSelector)].map((el) => ({ text: el.textContent, top: Math.round(el.getBoundingClientRect().top) })),
    }),
    [ROW_TEXT, title] as const,
  )
}

/** The card at its full height, its grow over. */
async function cardOpen(page: Page): Promise<void> {
  await expect(page.locator(CARD)).toBeVisible()
  await expect.poll(() => page.locator(`${PAGE} .page-view-options`).evaluate((el) => (el as HTMLElement).style.height)).toBe('auto')
}

/** The palette gone and the rows' fade over, for a picture to look at: the card has the focus, so nothing is dimmed. */
async function settled(page: Page): Promise<void> {
  await expect(page.locator('.global-search-backdrop')).toHaveCount(0)
  await expect(page.locator(`${PAGE} .outline-item-row > *`).first()).toHaveCSS('opacity', '1')
}

/** The least ink of the card and all it holds: each element's opacity times its ancestors'. */
function faintest(page: Page): Promise<number> {
  return page.locator(CARD).evaluate((card) =>
    Math.min(
      ...[card, ...card.querySelectorAll('*')].map((el) => {
        let ink = 1
        for (let at: Element | null = el; at !== null; at = at.parentElement) ink *= Number(getComputedStyle(at).opacity)
        return ink
      }),
    ),
  )
}

/** Where the card's labels and controls stand inside it. */
function layout(page: Page) {
  return page.locator(CARD).evaluate((card) => {
    const at = card.getBoundingClientRect()
    return [...card.querySelectorAll('.view-panel-label, select, button')].map((el) => {
      const b = el.getBoundingClientRect()
      return [b.left - at.left, b.top - at.top, b.width, b.height].map((n) => Math.round(n))
    })
  })
}

/** Where the caret stands: the focused editor's text, and how many characters of it come before the caret. */
const caret = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    const sel = window.getSelection()
    if (!el || !sel?.focusNode || !el.contains(sel.focusNode)) return null
    const before = document.createRange()
    before.selectNodeContents(el)
    before.setEnd(sel.focusNode, sel.focusOffset)
    return { in: el.className, text: el.textContent, offset: before.toString().length }
  })

/** The node's own page, the caret in its title two letters in, the window in the mode. */
async function writeInTitle(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await editorWithText(page, 'Harbour log').click()
  await page.keyboard.press('ControlOrMeta+.')
  await expect(page.locator(TITLE)).toHaveText(['Harbour log'])
  await page.locator(TITLE).click()
  await runAction(page, 'Start writing mode')
  await expect(page.locator(MODE)).toHaveCount(1)
  await page.locator(TITLE).click()
  await page.keyboard.press('ControlOrMeta+ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => (await caret(page))?.offset).toBe('Harbour log'.length - 2)
}

/** The title's top once two readings agree: the mode's glide is over. */
async function atRest(page: Page, selector: string): Promise<void> {
  let last = NaN
  await expect
    .poll(async () => {
      const top = present(await page.locator(selector).boundingBox()).y
      const still = top === last
      last = top
      return still
    })
    .toBe(true)
}

/** Every frame's title top, from now until `stop` is called. */
async function recordTitle(page: Page): Promise<() => Promise<number[]>> {
  const recorder = await page.evaluateHandle((selector) => {
    const seen = { tops: [] as number[], done: false }
    const tick = () => {
      seen.tops.push(document.querySelector(selector)?.getBoundingClientRect().top ?? NaN)
      if (!seen.done) requestAnimationFrame(tick)
    }
    tick()
    return seen
  }, TITLE)
  return () =>
    recorder.evaluate((seen) => {
      seen.done = true
      return seen.tops
    })
}

test('View… from the palette with the caret in a node’s title shows the options in the mode, and Escape gives the caret back', async () => {
  const ws = await launchWith(LOG)
  const { page } = ws
  try {
    await writeInTitle(page)
    await atRest(page, TITLE)
    const before = await places(page, TITLE)
    const was = await caret(page)
    const stop = await recordTitle(page)

    await runAction(page, 'View…')
    await cardOpen(page)
    await expect(page.locator(SORT)).toBeFocused()
    await expect(page.locator(MODE)).toHaveCount(1)
    expect(await faintest(page)).toBe(1)
    // The title holds its place, and the rows move down by the card's own room.
    const tops = await stop()
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1)
    const room = await page.locator(`${PAGE} .page-view-options`).evaluate((el) => {
      const s = getComputedStyle(el)
      return el.getBoundingClientRect().height + parseFloat(s.marginTop) + parseFloat(s.marginBottom)
    })
    const open = await places(page, TITLE)
    for (const [i, row] of open.rows.entries()) expect(Math.abs(row.top - present(before.rows[i]).top - room)).toBeLessThanOrEqual(1)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t)
      }, theme)
      await settled(page)
      await page.screenshot({ path: test.info().outputPath(`card-in-mode-${theme}.png`), caret: 'initial' })
    }

    // Closed with nothing chosen, the page is as it was, the caret where it was.
    await page.keyboard.press('Escape')
    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator(MODE)).toHaveCount(1)
    await expect.poll(() => caret(page)).toEqual(was)
    await standsAs(page, TITLE, before)

    // A choice takes effect, and the rows fill the same places in their new order.
    await runAction(page, 'View…')
    await cardOpen(page)
    await choose(page.locator(SORT), 'Text')
    await expect.poll(async () => (await places(page, TITLE)).rows.map((r) => r.text)).toEqual(['Bail the skiff', 'Mend the net', 'Splice the line'])
    await expect.poll(() => workspaceText(ws.dir)).toContain(':SORT: text')
    await page.keyboard.press('Escape')
    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator(MODE)).toHaveCount(1)
    await expect.poll(() => caret(page)).toEqual(was)
    await expect.poll(async () => (await places(page, TITLE)).rows.map((r) => r.top)).toEqual(before.rows.map((r) => r.top))
  } finally {
    await ws.close()
  }
})

test('the card stands in the mode as outside it, and a press elsewhere closes it', async () => {
  const ws = await launchWith(LOG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    await editorWithText(page, 'Harbour log').click()
    await page.keyboard.press('ControlOrMeta+.')
    await expect(page.locator(TITLE)).toHaveText(['Harbour log'])
    await page.locator(TITLE).click()
    await runAction(page, 'View…')
    await cardOpen(page)
    const outside = await layout(page)

    // Left open as the mode starts, it goes with the page's other furniture, and comes back with it.
    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    await expect(page.locator(CARD)).toHaveCount(0)
    await runAction(page, 'Leave writing mode')
    await cardOpen(page)
    // The caret is the title's as the mode ends: Esc steps out one level,
    // out of the title first, as from a row, and the next closes the card (D147).
    await page.keyboard.press('Escape')
    await expect(page.locator(TITLE)).not.toBeFocused()
    await expect(page.locator(CARD)).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator(CARD)).toHaveCount(0)

    await page.locator(TITLE).click()
    await runAction(page, 'Start writing mode')
    await expect(page.locator(MODE)).toHaveCount(1)
    // The caret is the title's again a moment after the mode starts.
    await expect(page.locator(TITLE)).toBeFocused()
    await runAction(page, 'View…')
    await cardOpen(page)
    expect(await layout(page)).toEqual(outside)

    // A press on the page's empty room: closed, the caret back in the title.
    await page.mouse.click(20, 500)
    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator(TITLE)).toBeFocused()
    await expect(page.locator(MODE)).toHaveCount(1)

    // A press in a row: closed, the caret where the press put it.
    await runAction(page, 'View…')
    await cardOpen(page)
    await editorWithText(page, 'Bail the skiff').click()
    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(editorWithText(page, 'Bail the skiff')).toBeFocused()
    await expect(page.locator(MODE)).toHaveCount(1)

    // Asked for in the mode, it stays as the mode ends.
    await page.locator(TITLE).click()
    await runAction(page, 'View…')
    await cardOpen(page)
    await runAction(page, 'Leave writing mode')
    await expect(page.locator(MODE)).toHaveCount(0)
    await cardOpen(page)
  } finally {
    await ws.close()
  }
})

const DAY = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}${datetree([{ offset: 0, rows: ['Mend the net', 'DONE Tar the hull', 'Coil the rope'] }])}`

test('a day’s View… from its title’s menu shows the options in the mode, and Escape closes them there', async () => {
  const ws = await launchOn(CALENDAR_NOW)(DAY)
  const { page } = ws
  const title = `${PAGE} .section-title`
  try {
    await gotoSection(page, 'Calendar')
    await expect(editorWithText(page, 'Mend the net')).toBeVisible()
    await writeFrom(page, 'Mend the net')
    await atRest(page, title)
    const before = await places(page, title)

    const view = async () => {
      await page.locator(title).click({ button: 'right' })
      await page.locator('.block-context-menu-item', { hasText: 'View…' }).click()
      await cardOpen(page)
      await expect(page.locator(SORT)).toBeFocused()
      await expect(page.locator(MODE)).toHaveCount(1)
      expect(await faintest(page)).toBe(1)
    }
    await view()
    await page.keyboard.press('Escape')
    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator(MODE)).toHaveCount(1)
    await standsAs(page, title, before)

    // A button in the card holds the focus: Escape is still the card's, and the mode stays.
    await view()
    await page.locator(CARD).getByRole('radio', { name: 'Hide' }).click()
    await expect(editorWithText(page, 'Tar the hull')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator(CARD)).toHaveCount(0)
    await expect(page.locator(MODE)).toHaveCount(1)
    // The two rows left stand in the first two places.
    const [mend, , coil] = before.rows
    await standsAs(page, title, { title: before.title, rows: [present(mend), { text: present(coil).text, top: present(before.rows[1]).top }] })
  } finally {
    await ws.close()
  }
})

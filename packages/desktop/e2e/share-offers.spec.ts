// The people a handle could mean, in the Share window (backlog #2473): the
// picker's surface and rows under the field, its keys, and what they look like,
// read from pixels in both themes. Every name and address is invented.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { colourDistance, mainColour, textInk, type Ink, type Rgb } from './ink.js'
import { buttonOf, dialogOf, firstShare, member, withStand } from './network-support.js'
import { ANA, ANA_TREE, BEA, BEA_TREE, CAMPING, MAIN, closeShare, makeIdentity, setTheme, showTrip, tripRow } from './shared-node-support.js'
import { gotoSection, type Workspace } from './workspace.js'

/** Someone whose handle is too long for one line beside "First time sharing with them". */
const BENEDITA = 'Benedita Sousa'
const LONG = 'benedita-sousa-of-the-harbour'
/** As little as two grounds may differ and still be told apart: about 0.02 is what the eye sees side by side. */
const SEEN = 0.02

const list = (page: Page): Locator => page.locator('.share-offers')
const rows = (page: Page): Locator => list(page).locator('.picker-item')
const lit = (page: Page): Locator => list(page).locator('.picker-item.is-active')
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/people-${name}.png` })
}

/** The ground a row draws at its left edge, beside its words, and the list's own surface left of the row. */
async function grounds(page: Page, row: Locator): Promise<{ row: Rgb; surface: Rgb }> {
  const at = present(await row.boundingBox())
  const surface = present(await list(page).boundingBox())
  const patch = (x: number) => ({ x, y: at.y + at.height / 2 - 4, width: 4, height: 8 })
  return { row: await mainColour(page, patch(at.x + 3)), surface: await mainColour(page, patch(surface.x + 3)) }
}

/** Says how far `row`'s ground stands from the surface, and holds it to a difference that shows. */
async function shows(page: Page, row: Locator, what: string): Promise<void> {
  const drawn = await grounds(page, row)
  const apart = colourDistance(drawn.row, drawn.surface)
  console.log(`[offers] ${what}: row ${drawn.row.join(',')} on surface ${drawn.surface.join(',')}, ${apart.toFixed(3)} OKLab apart`)
  expect(apart, what).toBeGreaterThan(SEEN)
}

/** Nothing of a row's words is cut: they wrap inside it, and the row draws all of the handle. */
async function whole(row: Locator, handle: string): Promise<void> {
  await expect(row.locator('.person-handle')).toContainText(`@${handle}@`)
  expect(
    await row.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const words = [...el.querySelectorAll<HTMLElement>('.picker-item-content, .person-words, .person-name, .person-handle, .share-standing')]
      return words.filter((one) => {
        const drawn = [...one.getClientRects()]
        const outside = drawn.some((rect) => rect.left < box.left - 0.5 || rect.right > box.right + 0.5 || rect.bottom > box.bottom + 0.5)
        return outside || (getComputedStyle(one).overflowX !== 'visible' && one.scrollWidth > one.clientWidth)
      }).length
    }),
  ).toBe(0)
}

/** The list stands inside the window, whatever the dialog under it does. */
async function inTheWindow(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const box = document.querySelector('.share-offers')?.getBoundingClientRect()
        return box !== undefined && box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth
      }),
    )
    .toBe(true)
}

/** `ws`'s window, `height` px tall; answers the height it was. */
async function heighten(ws: Workspace, height: number): Promise<number> {
  return ws.app.evaluate(({ BrowserWindow }, h) => {
    const window = BrowserWindow.getAllWindows()[0]
    if (window === undefined) return 0
    const [width = 1280, was = 800] = window.getSize()
    window.setSize(width, h)
    return was
  }, height)
}

const middle = (ink: Ink): number => (ink.top + ink.bottom) / 2

/** How far "First time sharing with them" stands below the middle of the person's two lines, from their capitals and digits. */
async function offCentre(page: Page, row: Locator, port: string): Promise<number> {
  const name = await textInk(page, row.locator('.person-name'), 'B')
  const handle = await textInk(page, row.locator('.person-handle'), port)
  const first = await textInk(page, row.locator('.share-standing'), 'F')
  return middle(first) - (middle(name) + middle(handle)) / 2
}

test('the people a handle could mean are the picker’s rows under the field, with its keys', async () => {
  test.setTimeout(300_000)
  await withStand(async ({ open, relay }) => {
    const anas = await open(ANA_TREE)
    const a = anas.page
    for (const [name, handle] of [
      [BEA, 'bea'],
      [BENEDITA, LONG],
    ] as const) {
      const { page } = await open(BEA_TREE)
      await makeIdentity(page)
      await gotoSection(page, 'Notebook')
      await firstShare(page, page.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', name, handle)
      await closeShare(page)
    }
    await makeIdentity(a)
    await showTrip(a)
    await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
    const field = dialogOf(a).getByLabel('Share with', { exact: true })
    const port = present(relay.domain.split(':')[1])

    // Someone never shared with, found by her whole handle: one row, highlighted, which Enter adds.
    await field.fill('@bea')
    await expect(rows(a)).toHaveCount(1)
    await expect(lit(a)).toContainText('First time sharing with them')
    await whole(rows(a), 'bea')
    const under = present(await field.boundingBox())
    const surface = present(await list(a).boundingBox())
    expect(surface.y, 'the list opens under the field').toBeGreaterThanOrEqual(under.y + under.height)
    expect(Math.abs(surface.x - under.x)).toBeLessThan(1)
    expect(Math.abs(surface.width - under.width)).toBeLessThan(1)
    for (const theme of ['light', 'dark']) {
      await setTheme(a, theme)
      await shows(a, rows(a), `${theme}, the row Enter adds`)
      const off = await offCentre(a, rows(a), port)
      console.log(`[offers] ${theme}: "First time sharing with them" stands ${off.toFixed(2)} px below the middle of the person’s words`)
      expect(Math.abs(off)).toBeLessThanOrEqual(0.75)
      await shot(a, `first-time-${theme}`)
    }

    // Escape closes the list and leaves the window; ↓ opens it again; a press on the field leaves it open.
    await a.keyboard.press('Escape')
    await expect(list(a)).toHaveCount(0)
    await expect(dialogOf(a)).toHaveCount(1)
    await expect(field).toHaveValue('@bea')
    await a.keyboard.press('ArrowDown')
    await expect(rows(a)).toHaveCount(1)
    await field.click()
    await expect(rows(a)).toHaveCount(1)
    await field.press('Enter')
    await expect(list(a)).toHaveCount(0)
    await expect(member(a, BEA)).toContainText('Not shared yet')

    // A long handle wraps and shows whole, and a short window holds the list inside itself.
    await field.fill(`@${LONG}`)
    await expect(rows(a)).toContainText(BENEDITA)
    await whole(rows(a), LONG)
    const tall = await heighten(anas, 420)
    await inTheWindow(a)
    await whole(rows(a), LONG)
    for (const theme of ['light', 'dark']) {
      await setTheme(a, theme)
      await shot(a, `long-short-window-${theme}`)
    }
    await heighten(anas, tall)
    // A press on the row adds her.
    await rows(a).click()
    await expect(list(a)).toHaveCount(0)
    await expect(member(a, BENEDITA)).toContainText('Not shared yet')
    await buttonOf(a, 'Share').click()
    await expect(dialogOf(a)).toHaveCount(0, { timeout: 15_000 })

    // On another node both are people shared with before, and "sousa" could mean either: none is highlighted.
    await gotoSection(a, 'Notebook')
    await a.locator(`${MAIN} .outline-item-row[data-row-block-id="${CAMPING}"] .block-editor-input`).first().click({ button: 'right' })
    await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
    await expect(dialogOf(a).locator('.confirm-title')).toHaveText('Share Camping list')
    await field.fill('sousa')
    await expect(rows(a)).toHaveCount(2)
    await expect(lit(a)).toHaveCount(0)
    await expect(list(a)).not.toContainText('First time')
    for (const theme of ['light', 'dark']) {
      await setTheme(a, theme)
      // Under the pointer.
      await rows(a).nth(0).hover()
      await expect(rows(a).nth(0)).toHaveClass(/is-active/)
      await expect(lit(a)).toHaveCount(1)
      await shows(a, rows(a).nth(0), `${theme}, the row under the pointer`)
      await shot(a, `hover-${theme}`)
      // By the arrows, which go round.
      await a.keyboard.press('ArrowDown')
      await expect(rows(a).nth(1)).toHaveClass(/is-active/)
      await expect(lit(a)).toHaveCount(1)
      await shows(a, rows(a).nth(1), `${theme}, the row the arrows went to`)
      await shot(a, `arrows-${theme}`)
      await a.keyboard.press('ArrowDown')
      await expect(rows(a).nth(0)).toHaveClass(/is-active/)
      await a.keyboard.press('ArrowUp')
      await expect(rows(a).nth(1)).toHaveClass(/is-active/)
      // The pointer is taken off the list, so the next theme's hover moves.
      await a.mouse.move(1, 1)
    }
    // A window too short for both rows: the list stays inside it, and scrolls to the row the arrows go to.
    await heighten(anas, 220)
    await inTheWindow(a)
    for (const row of [0, 1]) {
      await expect(rows(a).nth(row === 0 ? 1 : 0)).toHaveClass(/is-active/)
      await a.keyboard.press('ArrowDown')
      await expect(rows(a).nth(row)).toHaveClass(/is-active/)
      await expect(rows(a).nth(row)).toBeInViewport({ ratio: 0.99 })
    }
    const view = await list(a)
      .locator('.picker-list')
      .evaluate((el) => ({ shown: el.clientHeight, whole: el.scrollHeight }))
    console.log(`[offers] in a short window the list shows ${String(view.shown)} px of ${String(view.whole)} px`)
    expect(view.shown, 'too short for both, so the list scrolls').toBeLessThan(view.whole)
    await shot(a, 'two-short-window')
    await heighten(anas, tall)
    const second = present(await rows(a).nth(1).locator('.person-name').textContent())
    await field.press('Enter')
    await expect(member(a, second)).toContainText('Not shared yet')
    // With one left it could only mean them; Escape closes the list, and the next Escape the window.
    await field.fill('sousa')
    await expect(lit(a)).toHaveCount(1)
    await a.keyboard.press('Escape')
    await expect(list(a)).toHaveCount(0)
    await expect(dialogOf(a)).toHaveCount(1)
    await a.keyboard.press('Escape')
    await expect(dialogOf(a)).toHaveCount(0)
  })
})

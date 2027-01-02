// A node's text keeps its row's whole width in Network too (backlog #2190): what With me and By me say of a node and
// their buttons stand on the line over its row. Held at a 640 px window and at the least column, with a long title and
// long names, in two copies of the app (`network-support.ts`). Every name is invented.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { MAIN, ANA_TREE, BEA_TREE, TRIP, closeShare, makeIdentity, setTheme, showTrip, tripRow } from './shared-node-support.js'
import { heading } from '../test-support/org-headings.js'
import { inkIn, textInk, type Ink } from './ink.js'
import { buttonOf, dialogOf, firstShare, group, squeezedRows, withStand } from './network-support.js'
import { gotoSection, type Workspace } from './workspace.js'

/** The sidebar's width, and the least a page's column is given (#2242), as in `row-width-lists.spec.ts`. */
const WINDOWS = [640, 440]

const TITLE = 'Trip plan: ferries, the cabin keys and who brings what'
const ANA_LONG = 'Anastasia Featherstonehaugh-Worthington of the Allotment Society'
const BEA_LONG = 'Beatrix Montgomery-Vandersloot, keeper of the harbour calendar'

async function widthOf(ws: Workspace, width: number): Promise<void> {
  await ws.app.evaluate(({ BrowserWindow }, w) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(w, 900)
  }, width)
  await expect.poll(() => ws.page.evaluate(() => window.innerWidth)).toBe(width)
  await ws.page.waitForTimeout(600)
}

async function shoot(page: Page, name: string): Promise<void> {
  const shots = process.env['E2E_SHOTS']
  if (shots === undefined) return
  mkdirSync(shots, { recursive: true })
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shots, `${name}-${theme}.png`) })
  }
  await setTheme(page, 'light')
}

/**
 * With me's field shows its whole placeholder, in both themes: its words in the field's own font fit the room inside its
 * padding, and their ink, ellipsis included, ends a pixel or more inside that room, which a cut one reaches.
 */
async function placeholderFits(page: Page, where: string): Promise<void> {
  const field = group(page, 'With me').getByRole('textbox', { name: 'Link to the node' })
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const box = await field.evaluate((el: HTMLInputElement) => {
      const style = getComputedStyle(el)
      const canvas = document.createElement('canvas').getContext('2d')
      if (canvas === null) throw new Error('no canvas')
      canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      canvas.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
      const rect = el.getBoundingClientRect()
      const left = rect.left + el.clientLeft + parseFloat(style.paddingLeft)
      const right = rect.left + el.clientLeft + el.clientWidth - parseFloat(style.paddingRight)
      return { y: rect.top, height: rect.height, end: rect.right, left, right, words: canvas.measureText(el.placeholder).width }
    })
    // Read past the content box, almost to the field's edge, so ink that ran over it would show.
    const ink = present(await inkIn(page, { x: box.left - 2, y: box.y + 5, width: box.end - box.left - 1, height: box.height - 10 }, 30))
    console.log(
      `[placeholder] ${where}, ${theme}: words ${box.words.toFixed(2)} px in a box of ${(box.right - box.left).toFixed(2)} px; ink ${(ink.left - box.left).toFixed(2)} px from its start, ${(box.right - ink.right).toFixed(2)} px before its end`,
    )
    expect.soft(box.words, `${where}: the placeholder fits the field`).toBeLessThanOrEqual(box.right - box.left)
    expect.soft(box.right - ink.right, `${where}, ${theme}: the placeholder’s ink ends inside the field`).toBeGreaterThanOrEqual(1)
  }
  await setTheme(page, 'light')
}

/** `list`'s one row keeps its width, and its line stands over it, inside the list. */
async function keepsItsWidth(page: Page, list: 'With me' | 'By me', where: string): Promise<void> {
  const entry = group(page, list).locator('.references-entry')
  await expect(entry.locator('.outline-item-row')).toHaveCount(1)
  await expect.poll(() => squeezedRows(page), { message: where }).toEqual([])
  const about = present(await entry.locator('.references-entry-about').boundingBox())
  const row = present(await entry.locator('.outline-item-row').boundingBox())
  // The line is pulled 4 px towards the row, into the air over its text.
  expect(about.y + about.height, `${where}: the line ends over the row`).toBeLessThanOrEqual(row.y + 2)
  expect(about.x + about.width, `${where}: the line ends with the row`).toBeLessThanOrEqual(row.x + row.width + 0.5)
  if (list === 'By me') {
    const button = present(await entry.getByRole('button', { name: 'Share…', exact: true }).boundingBox())
    expect(button.x + button.width, `${where}: Share… inside the line`).toBeLessThanOrEqual(about.x + about.width + 0.5)
    const name = entry.locator('.network-who-name')
    expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth), `${where}: the long name is cut`).toBe(true)
    const rest = entry.locator('.network-who-rest')
    // Its text against its box, to the fraction of a pixel that draws an ellipsis, which `scrollWidth` rounds away.
    const over = await rest.evaluate((el) => {
      const text = document.createRange()
      text.selectNodeContents(el)
      return text.getBoundingClientRect().width - el.getBoundingClientRect().width
    })
    expect(over, `${where}: what they may do is whole`).toBeLessThanOrEqual(0.001)
    await expect(entry.locator('.network-who')).toHaveAttribute('title', `${BEA_LONG} · can edit`)
    await shareStandsWithWords(page, entry, where)
  }
}

/** Share… stands on its words' line: its S against the B the name starts with, from pixels, in both themes. */
async function shareStandsWithWords(page: Page, entry: Locator, where: string): Promise<void> {
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const words = await textInk(page, entry.locator('.network-who-name'), 'B')
    const share = await textInk(page, entry.getByRole('button', { name: 'Share…', exact: true }), 'S')
    const off = (words.top + words.bottom) / 2 - (share.top + share.bottom) / 2
    console.log(`[ink] ${where}, ${theme}: Share… ${off.toFixed(2)} px off its words`)
    expect.soft(Math.abs(off), `${where}, ${theme}: Share… level with its words`).toBeLessThanOrEqual(0.75)
  }
  await setTheme(page, 'light')
}

test('With me and By me keep each row’s width, with a long title and long names', async () => {
  test.setTimeout(300_000)
  await withStand(async ({ open }) => {
    const anas = await open(ANA_TREE.replace('Trip plan', TITLE))
    const beas = await open(BEA_TREE)
    const [a, b] = [anas.page, beas.page]
    await makeIdentity(a)
    await makeIdentity(b)
    await gotoSection(b, 'Notebook')
    await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA_LONG, 'bea')
    await closeShare(b)
    await showTrip(a)
    await firstShare(a, tripRow(a), TITLE, ANA_LONG, 'ana')
    const field = dialogOf(a).getByLabel('Share with', { exact: true })
    await field.fill('@bea')
    await expect(dialogOf(a).locator('.share-offer')).toContainText('Beatrix')
    await field.press('Enter')
    await buttonOf(a, 'Share').click()
    await expect(a.getByText(/^Shared with Beatrix/)).toBeVisible({ timeout: 15_000 })
    await gotoSection(b, 'Network')
    await group(b, 'Requests').getByRole('button', { name: 'Accept', exact: true }).click({ timeout: 60_000 })
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText([TITLE], { timeout: 30_000 })

    await gotoSection(a, 'Network')
    await gotoSection(b, 'Network')
    await expect(group(a, 'By me').locator(`[data-row-block-id="${TRIP}"]`)).toHaveCount(1)
    await expect(group(b, 'With me').locator('.references-entry-note')).toContainText(ANA_LONG, { timeout: 30_000 })
    // Once Ana has heard that Bea accepted, the line says what Bea may do.
    await expect(group(a, 'By me').locator('.network-who')).toHaveAttribute('title', `${BEA_LONG} · can edit`, { timeout: 30_000 })
    for (const width of WINDOWS) {
      for (const ws of [anas, beas]) await widthOf(ws, width)
      await keepsItsWidth(a, 'By me', `By me, ${String(width)} px`)
      await keepsItsWidth(b, 'With me', `With me, ${String(width)} px`)
      for (const page of [a, b]) await placeholderFits(page, `${String(width)} px`)
      await shoot(a, `network-by-me-${String(width)}`)
      await shoot(b, `network-with-me-${String(width)}`)
    }
  })
})

const ALLOTMENT = '7d000000-0000-4000-8000-000000000001'
const BREAD = '7d000000-0000-4000-8000-000000000002'
/** Ana's tree with two nodes more, whose people don't accept. */
const TWO_MORE = `${ANA_TREE}${heading(3, 'Allotment rota', ALLOTMENT)}${heading(3, 'Bread orders', BREAD)}`

/** Names `handles` in `node`'s Share window, which `row`'s menu opens, and presses Share. */
async function shareBy(page: Page, node: string, title: string, handles: readonly string[]): Promise<void> {
  await page.locator(`${MAIN} .block-editor-input[data-block-id="${node}"]`).click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText(`Share ${title}`)
  const field = dialogOf(page).getByLabel('Share with', { exact: true })
  for (const handle of handles) {
    await field.fill(`@${handle}`)
    await expect(dialogOf(page).locator('.share-offer')).toContainText(`@${handle}@`)
    await field.press('Enter')
    await expect(field).toHaveValue('')
  }
  await buttonOf(page, 'Share').click()
  await expect(dialogOf(page)).toHaveCount(0, { timeout: 30_000 })
}

/**
 * The By me line of `node` keeps what follows the name whole: each of its lines is inside every box around it, its ink
 * reaches the end of the text, and it ends before Share…’s ink, which stands level with the line's first line. In both
 * themes, from pixels.
 */
async function noteIsWhole(page: Page, node: string, capital: string, where: string): Promise<void> {
  const entry = group(page, 'By me')
    .locator('.references-entry')
    .filter({ has: page.locator(`[data-row-block-id="${node}"]`) })
  const rest = entry.locator('.network-who-rest')
  const share = entry.getByRole('button', { name: 'Share…', exact: true })
  await share.scrollIntoViewIfNeeded()
  for (const theme of ['light', 'dark']) {
    await setTheme(page, theme)
    await page.mouse.move(0, 0)
    await page.waitForTimeout(300)
    const lines = await rest.evaluate((el) => {
      let end = Infinity
      for (let box: Element | null = el; box !== null && !box.classList.contains('references-entry-about'); box = box.parentElement)
        end = Math.min(end, box.getBoundingClientRect().right)
      const text = document.createRange()
      text.selectNodeContents(el)
      return [...text.getClientRects()].map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height, over: r.right - end }))
    })
    const button = await textInk(page, share, 'S')
    const first = await textInk(page, entry.locator('.network-who-name'), capital)
    const off = (first.top + first.bottom) / 2 - (button.top + button.bottom) / 2
    const inks: Ink[] = []
    for (const line of lines) inks.push(present(await inkIn(page, { x: line.x - 1, y: line.y, width: line.width + 1, height: line.height }, 30)))
    const over = Math.max(...lines.map((line) => line.over))
    const gap = Math.min(...inks.map((ink) => button.left - ink.right))
    const short = Math.max(...lines.map((line, i) => line.x + line.width - present(inks[i]).right))
    console.log(
      `[note] ${where}, ${theme}: ${String(lines.length)} line(s), ${over.toFixed(2)} px past its box, ink ${short.toFixed(2)} px short of its text, ${gap.toFixed(2)} px before Share…'s; Share… ${off.toFixed(2)} px off the first line`,
    )
    expect.soft(over, `${where}, ${theme}: the note is inside its boxes`).toBeLessThanOrEqual(0.01)
    expect.soft(short, `${where}, ${theme}: the note’s last letter is drawn`).toBeLessThanOrEqual(3)
    expect.soft(gap, `${where}, ${theme}: the note ends before Share…`).toBeGreaterThan(0)
    expect.soft(Math.abs(off), `${where}, ${theme}: Share… level with the first line`).toBeLessThanOrEqual(0.75)
  }
  await setTheme(page, 'light')
}

test('By me keeps the note of who hasn’t accepted whole, for one person and for three', async () => {
  test.setTimeout(300_000)
  await withStand(async ({ open }) => {
    // Each takes a handle and quits, so nobody answers what Ana shares.
    for (const [name, handle] of [
      [BEA_LONG, 'bea'],
      ['Cai Rocha', 'cai'],
      ['Dee Park', 'dee'],
    ] as const) {
      const theirs = await open(BEA_TREE)
      await makeIdentity(theirs.page)
      await gotoSection(theirs.page, 'Notebook')
      await firstShare(theirs.page, theirs.page.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', name, handle)
      await closeShare(theirs.page)
      await theirs.close()
    }
    const anas = await open(TWO_MORE)
    const a = anas.page
    await makeIdentity(a)
    await showTrip(a)
    await firstShare(a, tripRow(a), 'Trip plan', ANA_LONG, 'ana')
    await closeShare(a)
    await shareBy(a, ALLOTMENT, 'Allotment rota', ['bea'])
    await shareBy(a, BREAD, 'Bread orders', ['bea', 'cai', 'dee'])

    await gotoSection(a, 'Network')
    const notes = group(a, 'By me').locator('.network-who-rest')
    await expect(notes).toHaveText(['· Hasn’t accepted yet', 'and 2 others · Haven’t accepted yet'], { timeout: 30_000 })
    for (const width of WINDOWS) {
      await widthOf(anas, width)
      await expect.poll(() => squeezedRows(a), { message: `${String(width)} px` }).toEqual([])
      await noteIsWhole(a, ALLOTMENT, 'B', `one waiting, ${String(width)} px`)
      await noteIsWhole(a, BREAD, 'B', `three waiting, ${String(width)} px`)
      await shoot(a, `network-waiting-${String(width)}`)
    }
  })
})

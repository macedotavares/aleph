// A node's text keeps its row's whole width in Network too (backlog #2190): what With me and By me say of a node and
// their buttons stand on the line over its row. Held at a 640 px window and at the least column, with a long title and
// long names, in two copies of the app (`network-support.ts`). Every name is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { MAIN, ANA_TREE, BEA_TREE, TRIP, closeShare, makeIdentity, setTheme, showTrip, tripRow } from './shared-node-support.js'
import { inkIn } from './ink.js'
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
  const field = group(page, 'With me').getByRole('textbox', { name: 'Invitation link' })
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
  }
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
    await expect(group(b, 'With me').locator('.references-entry-about-text')).toContainText(ANA_LONG, { timeout: 30_000 })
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

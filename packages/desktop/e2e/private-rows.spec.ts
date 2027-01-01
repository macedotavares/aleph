// The grey "private node" row, end to end in two apps (docs/plans/private-rows.md, step 9): Ana's trip plan holds a
// clone of "Camping list", a node of her own outside it, between the ferry and the packing. Bea, who joins the trip
// plan and doesn't have that node, sees a grey row in its place. It says whose the node is, takes no click, key or
// drag, and stays where it is through what each of them does around it and a rebuild of the index. Once Ana shares the
// camping list and Bea joins it, the row is the camping list. Every name is invented.

import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { heading } from '../test-support/org-headings.js'
import { centreBelow, elementInk, textInk } from './ink.js'
import {
  ANA,
  ANA_TREE,
  CALL,
  CAMPING,
  FERRY,
  MAIN,
  PACK,
  TRIP,
  askToJoin,
  bound,
  closeShare,
  copied,
  openTrip,
  rowEditor,
  setTheme,
  withPair,
} from './shared-node-support.js'
import { joinedToast } from '../src/lib/sharing-words.js'
import { gotoSection } from './workspace.js'

const GREY = 'private node'

/** Ana's tree with a clone of the camping list after the ferry, as the link line the files write. */
const ANA_WITH_A_CLONE = ANA_TREE.replace(heading(4, 'Book the ferry', FERRY), (ferry) => `${ferry}**** [[id:${CAMPING}][Camping list]]\n`)

/** The grey rows of the page's own outline. */
const greyRow = (page: Page): Locator => page.locator(`${MAIN} .private-row`)

/** The rows the page draws under the trip plan, top to bottom, as their words. */
const drawn = (page: Page): Promise<string[]> =>
  page
    .locator(`${MAIN} .outline-item-row, ${MAIN} .private-row`)
    .evaluateAll((rows) => [
      ...new Set(rows.map((row) => (row.querySelector('.block-editor-input, .clone-pill')?.textContent ?? '').replace(/[\u200b\u00a0]/g, ' ').trim())),
    ])

/** The trip plan's rows on `page` among `words`, in the order drawn. */
const order = async (page: Page, words: readonly string[]): Promise<string[]> => (await drawn(page)).filter((row) => words.includes(row))

/** The rows under the trip plan as the app's index holds them, by their text. */
const under = async (page: Page): Promise<string[]> =>
  (await invokeIn<Array<{ block: { content: string } }>>(page, 'get_children', { parentId: TRIP })).map((row) => row.block.content)

const FERRY_TEXT = 'Book the ferry'
const CALL_TEXT = 'Call the harbour office'
const CAMPING_TEXT = 'Camping list'

/** A menu item's click, as the OS sends it for the item's key. */
async function clickMenu(app: ElectronApplication, label: string): Promise<void> {
  await app.evaluate(({ Menu }, l) => {
    const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === l) return item
        const inner = item.submenu ? find(item.submenu.items) : undefined
        if (inner) return inner
      }
      return undefined
    }
    const item = find(Menu.getApplicationMenu()?.items ?? [])
    if (!item) throw new Error(`no menu item ${l}`)
    item.click.call(item)
  }, label)
}

/** The block the caret is in. */
const focusedRow = (page: Page): Promise<string | null> => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset['blockId'] ?? null)

/** Drags the row `id` by its bullet to just under the row `to`, as its sibling. */
async function dragUnder(page: Page, id: string, to: string): Promise<void> {
  const bullet = present(await page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"] .outline-item-bullet`).first().boundingBox())
  const row = present(await page.locator(`${MAIN} .outline-item-row[data-row-block-id="${to}"]`).first().boundingBox())
  const from = { x: bullet.x + bullet.width / 2, y: bullet.y + bullet.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x, from.y - 8, { steps: 2 })
  await page.mouse.move(from.x, row.y + row.height - 3, { steps: 12 })
  await expect(page.locator('.outliner-dnd-indicator')).toHaveCount(1)
  await page.mouse.up()
  await expect(page.locator('.outliner-dnd-ghost')).toHaveCount(0)
}

test.describe('a node Bea doesn’t have, in the node Ana shares with her', () => {
  // Two launches with their identities, a share, a join and a relay: a minute or two on a busy Mac.
  test.describe.configure({ timeout: 300_000 })

  test('is a grey row where Ana’s stands, which takes no click, and the rows around it act as if side by side', async () => {
    await withPair(
      async ({ a, b, wb }) => {
        await expect(greyRow(b)).toHaveCount(1)
        expect(await order(b, [FERRY_TEXT, GREY, CALL_TEXT])).toEqual([FERRY_TEXT, GREY, CALL_TEXT])
        await expect(greyRow(b).locator('[role=note]')).toHaveAttribute('title', `A node ${ANA} hasn’t shared`)
        await expect(greyRow(a)).toHaveCount(0)

        // The bullet and the words stand on one line, as the rows' beside it do, and the grey is the pill's.
        for (const theme of ['light', 'dark']) {
          await setTheme(b, theme)
          const ferryRow = b.locator(`${MAIN} .outline-item-row[data-row-block-id="${FERRY}"]`).first()
          const off = centreBelow(
            await textInk(b, greyRow(b).locator('.private-row-text'), 'n'),
            await elementInk(b, greyRow(b).locator('.outline-item-bullet svg')),
          )
          const ferryOff = centreBelow(await textInk(b, rowEditor(b, FERRY), 'o'), await elementInk(b, ferryRow.locator('.outline-item-bullet svg')))
          expect(Math.abs(off - ferryOff)).toBeLessThanOrEqual(0.75)
          const colour = (el: Locator): Promise<string> => el.evaluate((node) => getComputedStyle(node).color)
          expect(await colour(greyRow(b).locator('.private-row-text'))).toBe(await colour(rowEditor(b, PACK).getByText(GREY, { exact: true }).first()))
        }

        // A click changes nothing: no caret, no page, no menu.
        await rowEditor(b, FERRY).click()
        await greyRow(b).locator('.private-row-text').click()
        await greyRow(b).locator('.private-row-text').click({ button: 'right' })
        await expect(b.locator('.block-context-menu')).toHaveCount(0)
        await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])

        // The arrow goes past it.
        await rowEditor(b, FERRY).click()
        await b.keyboard.press('ControlOrMeta+ArrowRight')
        await b.keyboard.press('ArrowDown')
        await expect.poll(() => focusedRow(b)).toBe(PACK)

        // Enter on each side lands on that side, for both.
        await rowEditor(b, FERRY).click()
        await b.keyboard.press('ControlOrMeta+ArrowRight')
        await b.keyboard.press('Enter')
        await b.keyboard.type('Check the tide')
        await expect.poll(() => under(a)).toContain('Check the tide')
        await rowEditor(b, PACK).click()
        await b.keyboard.press('ControlOrMeta+ArrowLeft')
        await b.keyboard.press('Enter')
        // The new row stands over "Pack", empty: its words keep it once the caret leaves it.
        await expect.poll(async () => (await under(b)).includes('')).toBe(true)
        const made = (await invokeIn<Array<{ block: { id: string; content: string } }>>(b, 'get_children', { parentId: TRIP })).find(
          (row) => row.block.content === '',
        )
        await rowEditor(b, present(made).block.id).click()
        await b.keyboard.type('Air the tent')
        const packed = (await under(a)).find((row) => row.startsWith('Pack'))
        await expect.poll(() => under(a)).toEqual([FERRY_TEXT, 'Check the tide', CAMPING_TEXT, 'Air the tent', present(packed), CALL_TEXT])
        expect(await order(b, [FERRY_TEXT, 'Check the tide', GREY, CALL_TEXT])).toEqual([FERRY_TEXT, 'Check the tide', GREY, CALL_TEXT])

        // Select All takes the rows and passes it by.
        await rowEditor(b, CALL).click()
        await clickMenu(wb.app, 'Select All')
        await clickMenu(wb.app, 'Select All')
        await expect(b.locator(`${MAIN} .outline-item-row.is-selected`)).toHaveCount(5)
        await expect(greyRow(b)).not.toHaveClass(/is-selected/)
        await b.keyboard.press('Escape')

        // A row Bea drags over it, and one she moves by the keys, leave it where it was for Ana.
        await dragUnder(b, CALL, FERRY)
        await expect.poll(() => under(a)).toEqual([FERRY_TEXT, CALL_TEXT, 'Check the tide', CAMPING_TEXT, 'Air the tent', present(packed)])
        await rowEditor(b, CALL).click()
        await b.keyboard.press('ControlOrMeta+Shift+ArrowUp')
        await expect.poll(() => under(a)).toEqual([CALL_TEXT, FERRY_TEXT, 'Check the tide', CAMPING_TEXT, 'Air the tent', present(packed)])
        expect(await order(b, [CALL_TEXT, FERRY_TEXT, 'Check the tide', GREY])).toEqual([CALL_TEXT, FERRY_TEXT, 'Check the tide', GREY])
      },
      { anaTree: ANA_WITH_A_CLONE },
    )
  })

  test('is in no search, Library or Graph, stays through a rebuild, and becomes the node once Ana shares it', async () => {
    await withPair(
      async ({ a, b, wb }) => {
        await expect(greyRow(b)).toHaveCount(1)
        for (const query of [GREY, CAMPING_TEXT]) {
          // The row that mentions it is found by its own words, and the node itself never.
          const found = await invokeIn<Array<{ block: { id: string } }>>(b, 'search_blocks', { query })
          expect(found.map((row) => row.block.id)).not.toContain(CAMPING)
        }
        expect(JSON.stringify(await invokeIn(b, 'open_graph', {}))).not.toContain(CAMPING)
        await gotoSection(b, 'Library')
        await expect(b.locator(`${MAIN} .outline-item-row`, { hasText: GREY })).toHaveCount(0)
        await expect(greyRow(b)).toHaveCount(0)
        await openTrip(b)
        await expect(greyRow(b)).toHaveCount(1)

        // The index built again from the files: the window loads afresh.
        const loaded = b.waitForEvent('load')
        await clickMenu(wb.app, 'Rebuild Index')
        await loaded
        await b.locator('.sidebar-item').first().waitFor()
        await openTrip(b)
        await expect(greyRow(b)).toHaveCount(1)
        expect(await order(b, [FERRY_TEXT, GREY, CALL_TEXT])).toEqual([FERRY_TEXT, GREY, CALL_TEXT])
        expect(await under(a)).toContain(CAMPING_TEXT)

        // Ana shares the camping list from its own row in her Notebook, and Bea joins it.
        await a
          .locator(`${MAIN} .outline-item-row[data-row-block-id="${CAMPING}"]`)
          .last()
          .locator('.block-editor-input, .clone-pill')
          .first()
          .click({ button: 'right' })
        await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
        const dialog = a.locator('.confirm-dialog')
        await expect(dialog.locator('.confirm-title')).toHaveText('Share Camping list')
        const before = await copied(a)
        await dialog.getByRole('button', { name: 'Copy invitation link' }).click()
        await expect.poll(() => copied(a), { timeout: 15_000 }).not.toBe(before)
        const link = await copied(a)
        await closeShare(a)
        await askToJoin(b, link, null)
        await expect(b.getByText(joinedToast('Camping list', ANA))).toBeVisible({ timeout: 45_000 })
        await gotoSection(b, 'Calendar')
        await openTrip(b)
        await expect(greyRow(b)).toHaveCount(0)
        await expect.poll(() => order(b, [FERRY_TEXT, CAMPING_TEXT, CALL_TEXT])).toEqual([FERRY_TEXT, CAMPING_TEXT, CALL_TEXT])
        await bound(a)
      },
      { anaTree: ANA_WITH_A_CLONE },
    )
  })
})

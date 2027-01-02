// A mention of a node its author keeps private, in a row that left the shared node (backlog #2436), end to end in two
// apps. Ana's trip plan holds "Pack [Camping list] and maps", and she hasn't shared the camping list. Bea moves that
// row out under her own "Garden jobs": the mention stays grey, reading "private node", with no line through it, and no
// empty node is made for it, through a rebuild of her index too. Once Ana shares the camping list, the link in Bea's own
// row takes its name and opens it. Every name is invented.

import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { colourDistance, inkIn, mainColour, type Rgb } from './ink.js'
import {
  ANA,
  CALL,
  CAMPING,
  FERRY,
  GARDEN,
  MAIN,
  PACK,
  TRIP,
  askToJoin,
  closeShare,
  copied,
  notebookRoot,
  rowEditor,
  selectIn,
  setTheme,
  withPair,
} from './shared-node-support.js'
import { joinedToast } from '../src/lib/sharing-words.js'

const OUTSIDE = 'A node someone else hasn’t shared'
const THEMES = ['light', 'dark'] as const

const link = (page: Page, row: string): Locator => rowEditor(page, row).locator(`.inline-link[data-link-id="${CAMPING}"]`)

/** What a tooltip over the link says: the layer moves a title it shows to `data-tip`. */
const tipOf = (pill: Locator): Promise<string | null> => pill.evaluate((el) => el.getAttribute('title') ?? el.getAttribute('data-tip'))

/** The rows under `parent`, as the app's index holds them. */
const under = async (page: Page, parent: string): Promise<string[]> =>
  (await invokeIn<Array<{ block: { id: string } }>>(page, 'get_children', { parentId: parent })).map((row) => row.block.id)

/** The box of the space between the link's two words, over the height a line through them crosses, clear of the line under them. */
const gapOf = (pill: Locator) =>
  pill.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const node = walker.nextNode()
    if (node === null) throw new Error('the link has no words')
    const at = (node.textContent ?? '').indexOf(' ')
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + 1)
    const box = range.getBoundingClientRect()
    // Whole pixels inside the gap: a fraction outside it takes in the edge of a letter.
    const [left, right] = [Math.ceil(box.left), Math.floor(box.right)]
    return { x: left, y: box.y + box.height * 0.3, width: right - left, height: box.height * 0.45 }
  })

/** Whether anything is drawn in the gap: a line through the words crosses it, and a letter never does. */
const crossed = async (page: Page, pill: Locator): Promise<boolean> => (await inkIn(page, await gapOf(pill), 30)) !== null

/** The link's ink in each theme. */
async function inks(page: Page, pill: Locator): Promise<Rgb[]> {
  const out: Rgb[] = []
  for (const theme of THEMES) {
    await setTheme(page, theme)
    await page.mouse.move(2, 400)
    out.push(await mainColour(page, present(await pill.boundingBox())))
  }
  return out
}

/** The app's own Rebuild Index, its click sent as the OS sends it. */
async function rebuild(app: ElectronApplication, page: Page): Promise<void> {
  const loaded = page.waitForEvent('load')
  await app.evaluate(({ Menu }) => {
    const items = (Menu.getApplicationMenu()?.items ?? []).flatMap((item) => item.submenu?.items ?? [])
    const item = items.find(({ label }) => label === 'Rebuild Index')
    if (item === undefined) throw new Error('no Rebuild Index')
    item.click.call(item)
  })
  await loaded
  await page.locator('.sidebar-item').first().waitFor()
}

/** Bea's Notebook with "Garden jobs" and the trip plan under it unfolded. */
async function showGarden(page: Page): Promise<void> {
  await notebookRoot(page)
  for (const [row, inside] of [
    [GARDEN, TRIP],
    [TRIP, FERRY],
  ] as const) {
    if ((await rowEditor(page, inside).count()) > 0) continue
    await rowEditor(page, row).click()
    await page.keyboard.press('ControlOrMeta+ArrowDown')
    await expect(rowEditor(page, inside)).toBeVisible()
  }
}

test.describe('a mention of a private node outside its shared node', () => {
  test.describe.configure({ timeout: 300_000 })

  test('stays grey with no line in the row Bea moved out, makes no node, and takes the node’s name once Ana shares it', async () => {
    await withPair(
      async (pair) => {
        const { a, b, wb } = pair
        await showGarden(b)
        const inside = link(b, PACK)
        await expect(inside).toHaveText('private node')
        await expect(inside).toHaveAttribute('data-private', '')
        const insideTip = await tipOf(inside)
        expect(insideTip).toContain(ANA)
        const before = await inks(b, inside)

        await selectIn(b, PACK, 0)
        await b.keyboard.press('Shift+Tab')
        await expect.poll(async () => (await under(b, GARDEN)).length, { timeout: 15_000 }).toBe(2)
        const own = present((await under(b, GARDEN))[1])
        expect(own).not.toBe(PACK)
        const outside = link(b, own)
        await expect(outside).toHaveText('private node')
        await expect(outside).toHaveAttribute('data-private', 'own')
        await expect(outside).not.toHaveAttribute('data-trashed')
        expect(await tipOf(outside)).toBe(OUTSIDE)

        const after = await inks(b, outside)
        for (const [i, theme] of THEMES.entries()) {
          expect(colourDistance(present(after[i]), present(before[i])), `the ink it had in the plan, ${theme}`).toBeLessThan(0.02)
          await setTheme(b, theme)
          expect(await crossed(b, outside), `no line through it, ${theme}`).toBe(false)
          // The same link drawn as one to a deleted node: the line the check looks for is one it sees.
          await outside.evaluate((el) => {
            el.removeAttribute('data-private')
            el.setAttribute('data-trashed', 'true')
          })
          expect(await crossed(b, outside), `the line of a deleted node, ${theme}`).toBe(true)
          await outside.evaluate((el) => {
            el.removeAttribute('data-trashed')
            el.setAttribute('data-private', 'own')
          })
        }

        // A click goes nowhere.
        await outside.click()
        await expect(b.locator(`${MAIN} .hoist-title`)).toHaveCount(0)

        // Undo gives the row back to the plan, its tooltip naming Ana again, and redo takes it out.
        await selectIn(b, own, 0)
        await b.keyboard.press('ControlOrMeta+z')
        await expect.poll(() => tipOf(link(b, PACK)), { timeout: 15_000 }).toBe(insideTip)
        await b.keyboard.press('ControlOrMeta+Shift+z')
        await expect(link(b, own)).toHaveAttribute('data-private', 'own', { timeout: 15_000 })
        await expect.poll(() => under(a, TRIP), { timeout: 15_000 }).toEqual([FERRY, CALL])

        // Built again from her files, the index holds no node for it.
        await rebuild(wb.app, b)
        await showGarden(b)
        await expect(link(b, own)).toHaveAttribute('data-private', 'own')
        await expect(invokeIn(b, 'get_block', { id: CAMPING })).rejects.toThrow()

        // Ana shares the camping list from its own row, and Bea joins it. Bea's row is on screen meanwhile.
        await a.locator(`${MAIN} .outline-item-row[data-row-block-id="${CAMPING}"] .block-editor-input`).last().click({ button: 'right' })
        await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
        const dialog = a.locator('.confirm-dialog')
        await expect(dialog.locator('.confirm-title')).toHaveText('Share Camping list')
        const had = await copied(a)
        await dialog.getByRole('button', { name: 'Copy invitation link' }).click()
        await expect.poll(() => copied(a), { timeout: 15_000 }).not.toBe(had)
        const invitation = await copied(a)
        await closeShare(a)
        await askToJoin(b, invitation, null)
        await expect(b.getByText(joinedToast('Camping list', ANA))).toBeVisible({ timeout: 45_000 })
        await notebookRoot(b)
        await expect(link(b, own)).toHaveText('Camping list')
        await expect(link(b, own)).not.toHaveAttribute('data-private')
        await expect(link(b, own)).not.toHaveAttribute('data-trashed')
        await link(b, own).click()
        await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Camping list'])
      },
      { placed: true },
    )
  })
})

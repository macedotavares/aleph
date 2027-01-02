// A delete of a shared node itself, and the end of its sharing (docs/plans/network.md, rules 18 to 20; docs/plans/shared-node.md,
// SN4 step 3; docs/plans/kept-copy.md; backlog #2229, #2345). Filed of the owner's delete: the menu and the shortcut did nothing
// and said nothing. The owner's delete now asks who loses the node, stops sharing it and sends it to the Trash, and Undo brings it
// back, shared. Stop sharing… in the Share window leaves the node the owner's own. Either way, and when the member is taken out or
// leaves, a member who placed it or wrote in it keeps a copy that is an ordinary node of their own, under ids of its own, which
// their page goes to, and they are told with Open (a leave they chose is told to nobody). The owner's stop and delete reach the
// member only once the notice that says it is done has closed, so an Undo while it shows changes nothing for her (#2361). A member's delete of the node takes only
// their place away, and it stays in Network with their pin (rule 20; backlog #2251). A selection of the owner's that holds it among
// other rows still rings and says why. The owner takes the member out by their line's button, and the member leaves from the Share
// window. Two copies on a relay: Ana's shares "Trip plan" and Bea's joins it, where it stands in Network alone until she places
// it, as the cases that need her to keep a copy have her do. Every name is invented.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { FAVORITES_BLOCK_ID, SHARED_NODE_STAYS } from '@aleph/shared'
import { centreBelow, elementInk, textInk } from './ink.js'
import { lineEndKey } from './line-keys.js'
import {
  ANA,
  BEA,
  CALL,
  CAMPING,
  FERRY,
  GARDEN,
  MAIN,
  TRIP,
  bothShow,
  closeShare,
  rowEditor,
  notebookRoot,
  placeTrip,
  rowText,
  selectIn,
  setTheme,
  showTrip,
  toastLayout,
  tripRow,
  withPair,
  type Pair,
} from './shared-node-support.js'
import { group } from './network-support.js'
import { gotoSection, workspaceText } from './workspace.js'

/** What a page heard since `listenTo`: each row or title that rang, and each error thrown past its handlers. */
interface Heard {
  bells: string[]
  failures: string[]
}

/** From now on, keeps each row or title that rings and each error the page throws past its handlers. */
async function listenTo(page: Page): Promise<void> {
  await page.evaluate(() => {
    const heard: Heard = { bells: [], failures: [] }
    Reflect.set(globalThis, '__heard', heard)
    new MutationObserver((records) => {
      for (const record of records) {
        const el = record.target as HTMLElement
        if (el.hasAttribute('data-bell')) heard.bells.push(el.dataset['rowBlockId'] ?? el.className)
      }
    }).observe(document.body, { attributes: true, attributeFilter: ['data-bell'], subtree: true })
    window.addEventListener('unhandledrejection', (event) => heard.failures.push(String(event.reason)))
  })
}

/** What the page heard since the last read; the bells start again from none. */
const heard = (page: Page): Promise<Heard> =>
  page.evaluate(() => {
    const kept = Reflect.get(globalThis, '__heard') as Heard
    const out = { bells: kept.bells, failures: kept.failures }
    kept.bells = []
    return out
  })

const toast = (page: Page): Locator => page.getByText(SHARED_NODE_STAYS)

/** The gesture rang once and said why, nothing was thrown, and the toast is gone before the next gesture asks for it again. */
async function refused(page: Page, rang: (bells: string[]) => boolean): Promise<void> {
  await expect(toast(page)).toBeVisible()
  const { bells, failures } = await heard(page)
  expect(failures).toEqual([])
  expect(bells).toHaveLength(1)
  expect(rang(bells)).toBe(true)
  await expect(toast(page)).toHaveCount(0, { timeout: 15_000 })
}

/** "Delete block" in the menu of what `on` is. */
async function deleteByMenu(page: Page, on: Locator): Promise<void> {
  await on.click({ button: 'right' })
  const entry = page.locator('.block-context-menu').getByText('Delete block', { exact: true })
  await expect(entry).toBeVisible()
  await entry.click()
}

const question = (page: Page): Locator => page.locator('.confirm-dialog')
const centre = (ink: { top: number; bottom: number }): number => (ink.top + ink.bottom) / 2

/** What the notice of a node no longer shared says first, whether a copy was kept or not. */
const ENDED = 'Trip plan is no longer shared with you.'
const ENDED_WITH_COPY = `${ENDED} Your copy is now your own node.`
/** What the question before a node's sharing ends says the others keep. */
const THEY_KEEP = `${BEA} keeps a copy of their own if they placed it or wrote in it. Later changes stop reaching them.`

/** From now on, keeps whether the page showed a toast saying `words`, which another toast may replace before it is read. */
async function watchForEnding(page: Page, words = ENDED): Promise<void> {
  await page.evaluate((text) => {
    const look = (): void => {
      if (document.body.innerText.includes(text)) Reflect.set(globalThis, '__sawEnding', true)
    }
    Reflect.set(globalThis, '__sawEnding', false)
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true })
    look()
  }, words)
}

const sawEnding = (page: Page): Promise<boolean> => page.evaluate(() => Reflect.get(globalThis, '__sawEnding') === true)

/** The row of the page that reads `text`, which in a copy is under an id of its own. */
const reading = (page: Page, text: string): Locator => page.locator(`${MAIN} .block-editor-input`).filter({ hasText: new RegExp(`^${text}$`) })

/**
 * The page is Bea's copy, an ordinary node of hers: titled as the node was, with nothing under the title naming Ana, and
 * "Book the ferry" reading `ferry` and hers to type in, under an id that isn't the shared row's.
 */
async function onTheCopy(page: Page, ferry: string): Promise<void> {
  await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 15_000 })
  await expect(page.locator(`${MAIN} .shared-page-line`)).toHaveCount(0)
  // The node's rows stay two frames after the line goes, so the copy is read once they are gone.
  await expect(page.locator(`${MAIN} .block-editor-input[data-block-id="${FERRY}"]`)).toHaveCount(0)
  await expect(reading(page, ferry)).toHaveAttribute('contenteditable', 'true')
  expect(await reading(page, ferry).getAttribute('data-block-id')).not.toBe(FERRY)
}

/** Bea was told, and her page, which was on the node, is on the copy she keeps. `watchForEnding` ran before the sharing ended. */
async function keepsACopy(pair: Pair, ferry: string): Promise<void> {
  const { b } = pair
  await expect.poll(() => sawEnding(b), { timeout: 30_000 }).toBe(true)
  await onTheCopy(b, ferry)
}

/** Ana takes Bea out by the button on her line, after a question that says what Bea keeps; the Share window is left closed. */
async function removeBea(a: Page): Promise<void> {
  await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
  await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  const bea = question(a).locator('.share-person', { hasText: BEA })
  await bea.getByRole('button', { name: `Remove ${BEA}` }).click()
  await expect(question(a).locator('.confirm-title')).toHaveText(`Remove ${BEA} from Trip plan?`)
  await expect(question(a)).toContainText(THEY_KEEP)
  await question(a).getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(a.getByText(`Removed ${BEA} from Trip plan`)).toBeVisible({ timeout: 15_000 })

  // The Share window is back, with Bea gone from it.
  await expect(question(a).locator('.confirm-title')).toHaveText('Share Trip plan')
  await expect(bea).toHaveCount(0, { timeout: 15_000 })
  await closeShare(a)
}

/** Bea's Notebook with her "Garden jobs" unfolded: the one row under it that reads "Trip plan". */
async function underGarden(page: Page): Promise<Locator> {
  await notebookRoot(page)
  const garden = page.locator(`${MAIN} .outline-item-row[data-row-block-id="${GARDEN}"]`).first()
  await garden.waitFor()
  const row = page.locator(`${MAIN} .outline-item-row[data-parent-block-id="${GARDEN}"]`).filter({ hasText: 'Trip plan' })
  if ((await row.count()) === 0) await garden.locator('.outline-item-toggle').first().click()
  await expect(row).toHaveCount(1)
  return row
}

/** Bea places the node, which her join left in Network alone, in her "Garden jobs" (`placeTrip`). */
async function placeUnderGarden(pair: Pair): Promise<void> {
  await placeTrip(pair)
  await expect(await underGarden(pair.b)).toHaveAttribute('data-row-block-id', TRIP)
}

test('the owner’s delete of a shared node asks, stops sharing it and sends it to the Trash, the member keeps a copy, and Undo shares it with them anew', async () => {
  test.setTimeout(300_000)
  await withPair(
    async (pair) => {
      const { a, b } = pair
      const onTrip = (bells: string[]) => bells[0] === TRIP

      // A selection that holds the node, from Ana's "Camping list" up to it: nothing of it goes, and it rings and says why once.
      await listenTo(a)
      await rowEditor(a, CAMPING).click()
      const picked = a.locator(`${MAIN} .outline-item-row.is-selected`)
      await expect(async () => {
        await a.keyboard.press('Shift+ArrowUp')
        expect(await picked.evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset['rowBlockId']))).toContain(TRIP)
      }).toPass({ intervals: [100], timeout: 10_000 })
      await a.keyboard.press('Backspace')
      await refused(a, onTrip)
      await expect(tripRow(a)).toHaveCount(1)
      await expect(rowEditor(a, CAMPING)).toHaveCount(1)
      await a.keyboard.press('Escape')

      // A row of the node is deleted by the menu, and goes for both.
      await deleteByMenu(a, rowEditor(a, CALL))
      await expect(rowEditor(a, CALL)).toHaveCount(0)
      await expect(rowEditor(b, CALL)).toHaveCount(0, { timeout: 15_000 })

      // Ana, who shares the node: the row's menu asks who loses it, and Cancel leaves everything as it was.
      await deleteByMenu(a, rowEditor(a, TRIP))
      await expect(question(a).locator('.confirm-title')).toHaveText('Delete Trip plan?')
      await expect(question(a)).toContainText(`Deleting this node stops sharing it. ${THEY_KEEP}`)
      await expect(question(a)).toContainText('The node goes to the Trash. Undo brings it back and shares it again.')
      await question(a).getByRole('button', { name: 'Cancel' }).click()
      await expect(question(a)).toHaveCount(0)
      await expect(tripRow(a)).toHaveCount(1)
      await selectIn(a, FERRY, 'Book the ferry'.length)
      await a.keyboard.type('!')
      await bothShow(pair, FERRY, 'Book the ferry!')

      // The shortcut with the caret in the row asks the same, and the press deletes it.
      await watchForEnding(b)
      await selectIn(a, TRIP, 0)
      await a.keyboard.press('ControlOrMeta+Shift+Backspace')
      await question(a).getByRole('button', { name: 'Delete and stop sharing' }).click()
      await expect(a.getByText('Deleted Trip plan and stopped sharing it')).toBeVisible({ timeout: 15_000 })
      await expect(question(a)).toHaveCount(0)
      await expect(tripRow(a)).toHaveCount(0)
      await expect(rowEditor(a, CAMPING)).toHaveCount(1)
      expect((await heard(a)).failures).toEqual([])

      // Bea keeps her copy, as it was when the sharing stopped, where she placed the node.
      await keepsACopy(pair, 'Book the ferry!')

      // Undo brings Ana's node back where it was, shared with Bea again.
      await rowEditor(a, CAMPING).click()
      await a.keyboard.press('ControlOrMeta+z')
      await expect(tripRow(a)).toHaveCount(1, { timeout: 15_000 })
      await showTrip(a)
      expect(await rowText(a, FERRY)).toBe('Book the ferry!')
      await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
      await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
      await expect(question(a).locator('.confirm-title')).toHaveText('Share Trip plan')
      await expect(question(a).locator('.share-person', { hasText: BEA })).toContainText('Can edit', { timeout: 15_000 })
      expect((await heard(a)).failures).toEqual([])

      // It reaches Bea as a new share, which waits in Network for her; her copy stays where she placed the node, apart from it.
      await gotoSection(b, 'Network')
      const waiting = group(b, 'With me').locator('.network-request', { hasText: 'Trip plan' })
      await expect(waiting.getByRole('button', { name: 'Open', exact: true })).toBeVisible({ timeout: 30_000 })
      const copy = await underGarden(b)
      await expect(copy).not.toHaveAttribute('data-row-block-id', TRIP)
      await copy.locator('.outline-item-bullet').first().dblclick()
      await onTheCopy(b, 'Book the ferry!')
    },
    { beaHandle: 'bea', placed: true },
  )
})

test('the owner’s Undo while the delete’s notice shows changes nothing for the member: her node stays live, with no copy and no new share', async () => {
  test.setTimeout(300_000)
  await withPair(
    async (pair) => {
      const { a, b } = pair
      await listenTo(a)
      await watchForEnding(b)
      await selectIn(a, TRIP, 0)
      await a.keyboard.press('ControlOrMeta+Shift+Backspace')
      await question(a).getByRole('button', { name: 'Delete and stop sharing' }).click()
      const notice = a.getByText('Deleted Trip plan and stopped sharing it')
      await expect(notice).toBeVisible({ timeout: 15_000 })
      await expect(tripRow(a)).toHaveCount(0)

      // Undo at once, while the notice shows: the node is back in Ana's outline, shared with Bea as it was.
      await rowEditor(a, CAMPING).click()
      await a.keyboard.press('ControlOrMeta+z')
      await expect(tripRow(a)).toHaveCount(1, { timeout: 15_000 })
      await showTrip(a)
      await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
      await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
      await expect(question(a).locator('.confirm-title')).toHaveText('Share Trip plan')
      await expect(question(a).locator('.share-person', { hasText: BEA })).toContainText('Can edit', { timeout: 15_000 })
      await closeShare(a)
      expect((await heard(a)).failures).toEqual([])

      // Past the notice's time, and past the longest a held stop waits for its window, Bea's node is the same live node: what Ana
      // types reaches its row, nothing told her it ended, and no share waits for her in Network.
      await expect(notice).toHaveCount(0, { timeout: 15_000 })
      await a.waitForTimeout(11_000)
      await selectIn(a, FERRY, 'Book the ferry'.length)
      await a.keyboard.type('!')
      await bothShow(pair, FERRY, 'Book the ferry!')
      expect(await sawEnding(b)).toBe(false)
      await expect(b.locator(`${MAIN} .shared-page-line`)).toHaveCount(1)
      await gotoSection(b, 'Network')
      await expect(group(b, 'With me')).toContainText('Trip plan')
      await expect(group(b, 'With me').locator('.network-request', { hasText: 'Trip plan' })).toHaveCount(0)
    },
    { beaHandle: 'bea' },
  )
})

/** Ana takes the node back from the Share window, after a question that says what Bea keeps. */
async function stopSharing(a: Page): Promise<void> {
  await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
  await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(question(a).locator('.confirm-title')).toHaveText('Share Trip plan')
  await expect(
    question(a)
      .locator('.share-person', { hasText: BEA })
      .getByRole('button', { name: `Remove ${BEA}` }),
  ).toBeVisible({ timeout: 15_000 })
  await question(a).getByRole('button', { name: 'Stop sharing…' }).click()
  await expect(question(a).locator('.confirm-title')).toHaveText('Stop sharing Trip plan?')
  await expect(question(a)).toContainText(THEY_KEEP)
  await question(a).getByRole('button', { name: 'Stop sharing', exact: true }).click()
  await expect(a.getByText('Stopped sharing Trip plan')).toBeVisible({ timeout: 15_000 })
  await expect(question(a)).toHaveCount(0)
}

test('Stop sharing… leaves the node its owner’s own, and the member a copy of their own', async () => {
  test.setTimeout(300_000)
  await withPair(
    async (pair) => {
      const { a } = pair
      await listenTo(a)

      // The button that takes Bea out sits on the line of what she may do, in both themes.
      await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
      await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
      const bea = question(a).locator('.share-person', { hasText: BEA })
      await expect(bea.getByRole('button', { name: `Remove ${BEA}` })).toBeVisible({ timeout: 15_000 })
      for (const theme of ['light', 'dark']) {
        await setTheme(a, theme)
        const dy = centre(await elementInk(a, bea.locator('.remove-button svg'), 1)) - centre(await elementInk(a, bea.locator('select'), 0))
        console.log(`[ink] the remove button against Bea’s role, ${theme}: ${dy.toFixed(2)}px`)
        expect(Math.abs(dy), `the remove button against Bea’s role, ${theme}: ${dy.toFixed(2)}px`).toBeLessThanOrEqual(0.75)
      }
      await setTheme(a, 'light')
      await closeShare(a)

      await watchForEnding(pair.b)
      await stopSharing(a)

      // Bea's copy is as the node was. What Ana writes from here is hers alone.
      await keepsACopy(pair, 'Book the ferry')
      await expect(tripRow(a)).toHaveCount(1)
      await showTrip(a)
      await selectIn(a, FERRY, 'Book the ferry'.length)
      await a.keyboard.type(' early')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry early')
      await expect(reading(pair.b, 'Book the ferry')).toBeVisible()

      // Her node is deleted as any node of hers is: no question, and it is gone from her outline.
      await deleteByMenu(a, rowEditor(a, TRIP))
      await expect(tripRow(a)).toHaveCount(0)
      await expect(question(a)).toHaveCount(0)
      expect((await heard(a)).failures).toEqual([])
    },
    { placed: true },
  )
})

test('the member’s copy stays under the node she placed it in, takes her typing and keeps it in her files', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
    const { a, b } = pair
    await placeUnderGarden(pair)

    await listenTo(b)
    await removeBea(a)
    // The row under "Garden jobs" is now her copy, and its rows take her typing at once.
    const copy = await underGarden(b)
    await expect(copy).not.toHaveAttribute('data-row-block-id', TRIP, { timeout: 30_000 })
    await copy.locator('.outline-item-toggle').first().click()
    const ferry = reading(b, 'Book the ferry')
    await expect(ferry).toHaveAttribute('contenteditable', 'true')
    await ferry.click()
    await b.keyboard.press(lineEndKey)
    await b.keyboard.type(' on Friday')
    await expect.poll(() => workspaceText(pair.wb.dir)).toContain('Book the ferry on Friday')
    expect((await heard(b)).failures).toEqual([])

    // Aleph started again from her files alone holds the copy there, with what she typed, and nothing of the shared node.
    await pair.wb.reopen()
    const kept = await underGarden(pair.b)
    await expect(kept).not.toHaveAttribute('data-row-block-id', TRIP)
    await kept.locator('.outline-item-bullet').first().dblclick()
    await onTheCopy(pair.b, 'Book the ferry on Friday')
    await expect(pair.b.locator(MAIN)).not.toContainText(ANA)
  })
})

test('the member’s Notebook, left on the node, opens on her copy where she walked to it, once she is taken out', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
    const { a, b } = pair
    await placeUnderGarden(pair)
    const title = b.locator(`${MAIN} .hoist-title`)

    // She walks into the node from her Notebook, which remembers the page while she is in Network.
    await (await underGarden(b)).locator('.outline-item-bullet').first().dblclick()
    await expect(title).toHaveText(['Trip plan'])
    await gotoSection(b, 'Network')
    await gotoSection(b, 'Notebook')
    await expect(title).toHaveText(['Trip plan'])
    await gotoSection(b, 'Network')

    await listenTo(b)
    await watchForEnding(b)
    await removeBea(a)
    await expect.poll(() => sawEnding(b), { timeout: 30_000 }).toBe(true)

    await gotoSection(b, 'Notebook')
    await onTheCopy(b, 'Book the ferry')
    await expect(b.locator(`${MAIN} .breadcrumb-bar`)).toContainText('Garden jobs')
    expect((await heard(b)).failures).toEqual([])
  })
})

test('the member’s delete of the node takes only her place away: it stays in Network with her pin, and Undo places it again', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
    const { b } = pair
    // Bea pins the node from its page's title.
    await b.locator(`${MAIN} .hoist-title`).click({ button: 'right' })
    await b.locator('.block-context-menu-item', { hasText: 'Pin to sidebar' }).click()
    const pinned = b.locator(`.sidebar-outline .outline-item-row[data-parent-block-id="${FAVORITES_BLOCK_ID}"][data-row-block-id="${TRIP}"]`)
    await expect(pinned).toBeVisible()

    // She places it in her "Garden jobs". Her delete from the title takes that one place away. Nothing rings, nothing says
    // why, and nothing is thrown.
    await placeTrip(pair)
    await listenTo(b)
    await deleteByMenu(b, b.locator(`${MAIN} .hoist-title`))
    const inGarden = b.locator(`${MAIN} .outline-item-row[data-parent-block-id="${GARDEN}"][data-row-block-id="${TRIP}"]`)
    await notebookRoot(b)
    await expect(inGarden).toHaveCount(0, { timeout: 15_000 })
    await expect(toast(b)).toHaveCount(0)
    expect(await heard(b)).toEqual({ bells: [], failures: [] })

    // The node stays hers to reach: pinned in the sidebar, and in Network.
    await expect(pinned).toBeVisible()
    await gotoSection(b, 'Network')
    await expect(group(b, 'With me')).toContainText('Trip plan')

    // Undo places it again in "Garden jobs".
    await b.keyboard.press('ControlOrMeta+z')
    await expect(await underGarden(b)).toHaveAttribute('data-row-block-id', TRIP)
    expect((await heard(b)).failures).toEqual([])
  })
})

test('the owner takes the member out by the button on their line, and the member’s Open goes to the copy they keep', async () => {
  test.setTimeout(300_000)
  await withPair(
    async (pair) => {
      const { a, b } = pair
      await listenTo(a)
      // Bea looks at a page of her own, so the notice is what takes her to the copy.
      await notebookRoot(b)
      await removeBea(a)

      const told = b.locator('.toast', { hasText: ENDED_WITH_COPY })
      await expect(told).toBeVisible({ timeout: 30_000 })
      const open = told.getByRole('button', { name: 'Open', exact: true })
      // The button's ink on the line's: its capital beside the line's, and the line's on the pill's middle, in both themes.
      for (const theme of ['light', 'dark']) {
        await setTheme(b, theme)
        const pill = await toastLayout(b, ENDED_WITH_COPY, 'T')
        const off = centreBelow(await textInk(b, open, 'O'), await textInk(b, told.locator('.toast-text'), 'T'))
        console.log(
          `[ink] ${theme}: Open's capital against the line's ${off.toFixed(2)} px; the line's against its pill's middle ${pill.off.toFixed(2)} px, ${String(pill.height)} px high`,
        )
        expect(Math.abs(off), `Open's capital against the line's, ${theme}: ${off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
        expect(Math.abs(pill.off), `the line against its pill, ${theme}: ${pill.off.toFixed(2)} px`).toBeLessThanOrEqual(0.75)
      }
      await setTheme(b, 'light')
      await open.click()
      await onTheCopy(b, 'Book the ferry')

      // The node is still Ana's shared node, and what she writes in it reaches Bea no more.
      await selectIn(a, FERRY, 'Book the ferry'.length)
      await a.keyboard.type(' early')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry early')
      await expect(reading(b, 'Book the ferry')).toBeVisible()

      // The notice is the one place that says it ended: no page of hers repeats it, and With me lists the node no more (#2199).
      expect(await b.locator(MAIN).innerText()).not.toMatch(/no longer shared/i)
      await gotoSection(b, 'Network')
      await expect(group(b, 'With me')).toBeVisible()
      expect(await b.locator(MAIN).innerText()).not.toMatch(/no longer shared|Trip plan/i)
      expect((await heard(a)).failures).toEqual([])
    },
    { placed: true },
  )
})

test('the member leaves from the Share window, goes to the copy they keep, and is gone from the owner’s list', async () => {
  test.setTimeout(300_000)
  await withPair(
    async (pair) => {
      const { a, b } = pair
      await listenTo(b)
      await watchForEnding(b)
      await b.locator(`${MAIN} .shared-page-line`).getByRole('button', { name: 'People…' }).click()
      await question(b).getByRole('button', { name: 'Leave…' }).click()
      await expect(question(b).locator('.confirm-title')).toHaveText('Leave Trip plan?')
      await expect(question(b)).toContainText('If you placed it or wrote in it, you keep a copy of your own, as the node is now.')
      await expect(question(b)).toContainText(`Undo can’t take you back. ${ANA} can share the node with you again.`)
      await question(b).getByRole('button', { name: 'Leave', exact: true }).click()
      await expect(b.getByText('Left Trip plan')).toBeVisible({ timeout: 15_000 })
      await expect(question(b)).toHaveCount(0)

      // Her window goes from the node, which is gone, to her copy, and nothing tells her what she chose herself.
      await onTheCopy(b, 'Book the ferry')
      expect((await heard(b)).failures).toEqual([])

      // Ana's Share window lists Bea no more, once the leave reached the room.
      await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
      await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
      await expect(question(a).locator('.confirm-title')).toHaveText('Share Trip plan')
      await expect(question(a).locator('.share-person', { hasText: BEA })).toHaveCount(0, { timeout: 30_000 })
      await closeShare(a)
      expect(await sawEnding(b)).toBe(false)
    },
    { placed: true },
  )
})

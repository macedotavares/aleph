// A delete of a shared node itself, and the end of its sharing (docs/plans/network.md, rules 18 to 20; docs/plans/shared-node.md,
// SN4 step 3; backlog #2229). Filed of the owner's delete: the menu and the shortcut did nothing and said nothing. The owner's
// delete now asks who loses the node, stops sharing it and sends it to the Trash, and Undo brings it back, shared. Stop sharing…
// in the Share window leaves the node the owner's own. Either way the member keeps a copy that stays as it is and says so. A
// member's delete of the node takes only their place away, and it stays in Network with their pin (rule 20; backlog #2251).
// A selection of the owner's that holds it among other rows still rings and says why. Duplicate on the
// copy that stays gives the member a node of their own (rule 19). The owner takes the member out by their line's button, and the
// member leaves from the Share window. Two copies on a relay: Ana's shares "Trip plan" and Bea's joins it. Every name is invented.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { FAVORITES_BLOCK_ID, SHARED_NODE_STAYS } from '@aleph/shared'
import { elementInk } from './ink.js'
import { lineEndKey } from './line-keys.js'
import {
  ANA,
  BEA,
  CALL,
  CAMPING,
  FERRY,
  MAIN,
  TRIP,
  bothShow,
  closeShare,
  rowEditor,
  rowText,
  selectIn,
  showTrip,
  tripRow,
  withPair,
  type Pair,
} from './shared-node-support.js'
import { group } from './network-support.js'
import { gotoSection } from './workspace.js'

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

async function setTheme(page: Page, theme: string): Promise<void> {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await page.waitForTimeout(250)
}
const ENDED_TOAST = 'Trip plan is no longer shared with you. Your copy stays as it is now.'

/** From now on, keeps whether the page showed the toast of a node no longer shared, which another toast may replace before it is read. */
async function watchForEnding(page: Page): Promise<void> {
  await page.evaluate((text) => {
    const look = (): void => {
      if (document.body.innerText.includes(text)) Reflect.set(globalThis, '__sawEnding', true)
    }
    Reflect.set(globalThis, '__sawEnding', false)
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true })
    look()
  }, ENDED_TOAST)
}

const sawEnding = (page: Page): Promise<boolean> => page.evaluate(() => Reflect.get(globalThis, '__sawEnding') === true)

/**
 * Bea's page of the node is a copy that stays as it is: she was told, it names Ana, says it is no longer shared, and its rows
 * take no typing. `watchForEnding` ran on her page before the sharing ended.
 */
async function keepsACopy(pair: Pair, ferry: string): Promise<void> {
  const { b } = pair
  await expect.poll(() => sawEnding(b), { timeout: 30_000 }).toBe(true)
  await expect(b.locator(`${MAIN} .shared-page-line`)).toHaveText('Ana Lima · No longer shared')
  await expect(b.locator(`${MAIN} [data-viewed="${TRIP}"]`).first()).toBeVisible()
  await expect(b.locator(MAIN).getByText(ferry, { exact: true })).toBeVisible()
  await expect(rowEditor(b, FERRY)).toHaveAttribute('contenteditable', 'false')
}

test('the owner’s delete of a shared node asks, stops sharing it and sends it to the Trash, the member keeps a copy, and Undo brings it back shared', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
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
    await expect(question(a)).toContainText(`Deleting this node stops sharing it. ${BEA} keeps a copy as it is now. Later changes stop reaching them.`)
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

    // Bea keeps her copy, as it was when the sharing stopped.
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
  })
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
  await expect(question(a)).toContainText(`${BEA} keeps a copy as it is now. Later changes stop reaching them.`)
  await question(a).getByRole('button', { name: 'Stop sharing', exact: true }).click()
  await expect(a.getByText('Stopped sharing Trip plan')).toBeVisible({ timeout: 15_000 })
  await expect(question(a)).toHaveCount(0)
}

test('Stop sharing… leaves the node its owner’s own, and the member a copy that stays as it is', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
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

    // Bea's copy stays as it was. What Ana writes from here is hers alone.
    await keepsACopy(pair, 'Book the ferry')
    await expect(tripRow(a)).toHaveCount(1)
    await showTrip(a)
    await selectIn(a, FERRY, 'Book the ferry'.length)
    await a.keyboard.type(' early')
    await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry early')
    await expect(pair.b.locator(MAIN).getByText('Book the ferry', { exact: true })).toBeVisible()

    // Her node is deleted as any node of hers is: no question, and it is gone from her outline.
    await deleteByMenu(a, rowEditor(a, TRIP))
    await expect(tripRow(a)).toHaveCount(0)
    await expect(question(a)).toHaveCount(0)
    expect((await heard(a)).failures).toEqual([])
  })
})

test('the member makes a copy they can edit from the one that stays, with Duplicate in its menu', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
    const { a, b } = pair
    await watchForEnding(b)
    await stopSharing(a)
    await keepsACopy(pair, 'Book the ferry')

    // On today's page, where the node landed when Bea joined it, Duplicate makes a node of her own beside the copy.
    await listenTo(b)
    await gotoSection(b, 'Calendar')
    await tripRow(b).locator('.block-editor-input').first().click({ button: 'right' })
    await b.locator('.block-context-menu').getByText('Duplicate', { exact: true }).click()
    const named = b.locator(`${MAIN} .block-editor-input`).filter({ hasText: /^Trip plan$/ })
    await expect(named).toHaveCount(2)
    const own = b.locator(`${MAIN} .block-editor-input:not([data-block-id="${TRIP}"])`).filter({ hasText: /^Trip plan$/ })
    await expect(own).toHaveAttribute('contenteditable', 'true')
    await own.click()
    await b.keyboard.press(lineEndKey)
    await b.keyboard.type(' of mine')
    await expect(own).toHaveCount(0)
    await expect(b.locator(`${MAIN} .block-editor-input`).filter({ hasText: /^Trip plan of mine$/ })).toHaveCount(1)
    // The copy that stays is as it was.
    await expect(rowEditor(b, TRIP)).toHaveText('Trip plan')
    await expect(rowEditor(b, TRIP)).toHaveAttribute('contenteditable', 'false')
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

    // Her delete from the title takes away her one place, on today's page where the node landed when she joined it. Nothing
    // rings, nothing says why, and nothing is thrown.
    await listenTo(b)
    await deleteByMenu(b, b.locator(`${MAIN} .hoist-title`))
    await gotoSection(b, 'Calendar')
    await expect(tripRow(b)).toHaveCount(0, { timeout: 15_000 })
    await expect(toast(b)).toHaveCount(0)
    expect(await heard(b)).toEqual({ bells: [], failures: [] })

    // The node stays hers to reach: pinned in the sidebar, and in Network.
    await expect(pinned).toBeVisible()
    await gotoSection(b, 'Network')
    await expect(group(b, 'With me')).toContainText('Trip plan')

    // Undo places it again on today's page.
    await gotoSection(b, 'Calendar')
    await b.keyboard.press('ControlOrMeta+z')
    await expect(tripRow(b)).toHaveCount(1, { timeout: 15_000 })
    expect((await heard(b)).failures).toEqual([])
  })
})

test('the owner takes the member out by the button on their line, and the member keeps a copy', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
    const { a } = pair
    await listenTo(a)
    await watchForEnding(pair.b)
    await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
    await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
    const bea = question(a).locator('.share-person', { hasText: BEA })
    await bea.getByRole('button', { name: `Remove ${BEA}` }).click()
    await expect(question(a).locator('.confirm-title')).toHaveText(`Remove ${BEA} from Trip plan?`)
    await expect(question(a)).toContainText(`${BEA} keeps a copy as it is now. Later changes stop reaching them.`)
    await question(a).getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(a.getByText(`Removed ${BEA} from Trip plan`)).toBeVisible({ timeout: 15_000 })

    // The Share window is back, with Bea gone from it.
    await expect(question(a).locator('.confirm-title')).toHaveText('Share Trip plan')
    await expect(bea).toHaveCount(0, { timeout: 15_000 })
    await closeShare(a)

    // Bea keeps her copy. The node is still Ana's shared node, and what she writes in it reaches Bea no more.
    await keepsACopy(pair, 'Book the ferry')
    await selectIn(a, FERRY, 'Book the ferry'.length)
    await a.keyboard.type(' early')
    await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry early')
    await expect(pair.b.locator(MAIN).getByText('Book the ferry', { exact: true })).toBeVisible()
    expect((await heard(a)).failures).toEqual([])
  })
})

test('the member leaves from the Share window, keeps a copy, and is gone from the owner’s list', async () => {
  test.setTimeout(300_000)
  await withPair(async (pair) => {
    const { a, b } = pair
    await listenTo(b)
    await watchForEnding(b)
    await b.locator(`${MAIN} .shared-page-line`).getByRole('button', { name: 'People…' }).click()
    await question(b).getByRole('button', { name: 'Leave…' }).click()
    await expect(question(b).locator('.confirm-title')).toHaveText('Leave Trip plan?')
    await expect(question(b)).toContainText('You keep a copy as it is now, to read and to copy from. Later changes stop reaching you.')
    await expect(question(b)).toContainText(`Undo can’t take you back. ${ANA} can share the node with you again.`)
    await question(b).getByRole('button', { name: 'Leave', exact: true }).click()
    await expect(b.getByText('Left Trip plan')).toBeVisible({ timeout: 15_000 })
    await expect(question(b)).toHaveCount(0)

    // Her copy stays as it is, and nothing tells her what she chose herself.
    await expect(b.locator(`${MAIN} .shared-page-line`)).toHaveText('Ana Lima · No longer shared')
    await expect(rowEditor(b, FERRY)).toHaveAttribute('contenteditable', 'false')
    expect((await heard(b)).failures).toEqual([])

    // Ana's Share window lists Bea no more, once the leave reached the room.
    await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
    await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
    await expect(question(a).locator('.confirm-title')).toHaveText('Share Trip plan')
    await expect(question(a).locator('.share-person', { hasText: BEA })).toHaveCount(0, { timeout: 30_000 })
    await closeShare(a)
    expect(await sawEnding(b)).toBe(false)
  })
})

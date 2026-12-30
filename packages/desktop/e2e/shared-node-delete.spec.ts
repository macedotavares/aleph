// A delete of a shared node itself (docs/plans/network.md, rule 20; backlog #2229). Filed of the owner's delete: the menu and
// the shortcut did nothing and said nothing. Until a node's sharing can be stopped (docs/plans/shared-node.md, SN4 step 3) the
// node stays, for its owner and for a member, and each gesture rings the row and says why. Two copies on a relay: Ana's
// shares "Trip plan" and Bea's joins it. Every name is invented.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { SHARED_NODE_STAYS } from '@aleph/shared'
import { CALL, CAMPING, FERRY, MAIN, TRIP, agree, bothShow, rowEditor, selectIn, tripRow, withPair } from './shared-node-support.js'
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

test('a shared node stays when its owner or a member deletes it, by the menu and by the shortcut, and each time it rings and says why', async () => {
  test.setTimeout(240_000)
  await withPair(async (pair) => {
    const { a, b } = pair
    const onTrip = (bells: string[]) => bells[0] === TRIP

    // Ana, who shares the node: the row's menu, then the shortcut with the caret in the row.
    await listenTo(a)
    await deleteByMenu(a, rowEditor(a, TRIP))
    await refused(a, onTrip)
    await selectIn(a, TRIP, 0)
    await a.keyboard.press('ControlOrMeta+Shift+Backspace')
    await refused(a, onTrip)
    await expect(tripRow(a)).toHaveCount(1)
    await expect(rowEditor(a, FERRY)).toBeVisible()

    // A selection that holds the node, from her "Camping list" up to it: nothing of it goes, and it rings and says why once.
    await rowEditor(a, CAMPING).click()
    const picked = a.locator(`${MAIN} .outline-item-row.is-selected`)
    await expect(async () => {
      await a.keyboard.press('Shift+ArrowUp')
      expect(await picked.evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset['rowBlockId']))).toContain(TRIP)
    }).toPass({ intervals: [100], timeout: 10_000 })
    expect(await picked.evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset['rowBlockId']))).toContain(CAMPING)
    await a.keyboard.press('Backspace')
    await refused(a, onTrip)
    await expect(tripRow(a)).toHaveCount(1)
    await expect(rowEditor(a, CAMPING)).toHaveCount(1)
    await a.keyboard.press('Escape')

    // Bea, who joined it: the menu of the page's title, then her place of the node on today's page.
    await listenTo(b)
    await deleteByMenu(b, b.locator(`${MAIN} .hoist-title`))
    await refused(b, (bells) => bells[0]?.includes('hoist-title-wrapper') === true)
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
    await gotoSection(b, 'Calendar')
    await tripRow(b).waitFor()
    await selectIn(b, TRIP, 0)
    await b.keyboard.press('ControlOrMeta+Shift+Backspace')
    await refused(b, onTrip)
    await expect(tripRow(b)).toHaveCount(1)

    // Nothing of the node changed for either, and it is live still: a letter Ana types reaches Bea.
    await tripRow(b).locator('.outline-item-bullet').first().dblclick()
    await expect(rowEditor(b, FERRY)).toHaveAttribute('data-shared', 'bound', { timeout: 30_000 })
    await selectIn(a, FERRY, 'Book the ferry'.length)
    await a.keyboard.type('!')
    await bothShow(pair, FERRY, 'Book the ferry!')
    await agree(pair)

    // A row of the node is deleted by the menu as it is by the shortcut, and goes for both. The rows left read alike.
    await deleteByMenu(a, rowEditor(a, CALL))
    await expect(rowEditor(a, CALL)).toHaveCount(0)
    await expect(rowEditor(b, CALL)).toHaveCount(0, { timeout: 15_000 })
    await bothShow(pair, FERRY, 'Book the ferry!')
    expect((await heard(a)).failures).toEqual([])
  })
})

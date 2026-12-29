// A shared node's History (docs/plans/shared-node.md, SN5; backlog #2213), end to end in two copies
// of the app: Ana and Bea each change a row of "Trip plan", and Ana reads who changed what, looks at
// the page as it was while Bea types on, puts it back for both, and undoes that. Bea reads the same
// versions, and once she can only view, she looks and restores nothing. Every name is invented.

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { give } from './network-support.js'
import { BEA, CALL, FERRY, MAIN, PACK, bothShow, bound, rowEditor, rowText, sharedPair, typeAt } from './shared-node-support.js'
import { invokeIn } from '../test-support/in-app.js'

const bar = (page: Page): Locator => page.locator('.history-bar')
const detail = (page: Page): Locator => page.locator('.history-bar-detail')
const press = (page: Page, name: string): Locator => bar(page).getByRole('button', { name, exact: true })

/** Opens the history of what `target`, a title or a row, stands for, at its newest version. */
async function openHistory(page: Page, target: Locator): Promise<void> {
  await target.click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'History' }).click()
  await expect(press(page, 'Close')).toBeEnabled()
  await expect(detail(page)).toBeVisible()
}

test('two people read who changed a shared node, and one puts it back for both', async () => {
  test.setTimeout(240_000)
  const pair = await sharedPair()
  const { a, b } = pair
  try {
    await typeAt(a, FERRY, 'Book the ferry'.length, ' on Friday')
    await bothShow(pair, FERRY, 'Book the ferry on Friday')
    // The row mentions a node of Ana's, which Bea reads as a private one.
    const [packed, packedAtBea] = [await rowText(a, PACK), await rowText(b, PACK)]
    await typeAt(b, PACK, packedAtBea.length, ', and the tent')
    await bothShow(pair, PACK, `${packed}, and the tent`, `${packedAtBea}, and the tent`)

    // Ana's: Bea's words are the newest version, the row they changed marked, and her own come before.
    await openHistory(a, a.locator(`${MAIN} .outline-item-row`, { hasText: 'Trip plan' }).first())
    await expect(a.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
    await expect(detail(a)).toHaveText(`${BEA}: 1 node under it`)
    const row = (id: string) => a.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"]`).first()
    await expect(row(PACK)).toHaveClass(/is-history-changed/)
    await expect(row(FERRY)).not.toHaveClass(/is-history-changed/)
    await a.screenshot({ path: test.info().outputPath('history.png') })
    await press(a, 'Older').click()
    await expect(detail(a)).toHaveText('You: 1 node under it')
    expect([await rowText(a, FERRY), await rowText(a, PACK)]).toEqual(['Book the ferry on Friday', packed])

    // The page of the past stays as it was while Bea types on, and shows nobody's caret.
    const called = await rowText(b, CALL)
    await typeAt(b, CALL, called.length, ' today')
    await expect.poll(async () => (await invokeIn<{ content: string }>(a, 'history_today_block', { id: CALL })).content).toContain(' today')
    expect(await rowText(a, CALL)).toBe(called)
    await expect(rowEditor(a, CALL)).not.toHaveAttribute('data-shared', 'bound')

    // The node as it was shared, put back for both.
    await press(a, 'Older').click()
    await expect(detail(a)).toHaveText('Shared')
    await expect(press(a, 'Older')).toBeDisabled()
    await expect(press(a, 'Restore')).toHaveAttribute('title', 'Put the page back as it was in this version, for everyone in the node.')
    await press(a, 'Restore').click()
    await expect(bar(a)).toHaveCount(0)
    await bound(a)
    await bothShow(pair, FERRY, 'Book the ferry')
    await bothShow(pair, PACK, packed, packedAtBea)
    await bothShow(pair, CALL, called)

    // One undo takes it back, with what Bea typed since where she typed it.
    await typeAt(b, FERRY, 0, 'Now: ')
    await bothShow(pair, FERRY, 'Now: Book the ferry')
    await a.locator(`${MAIN} .hoist-title`).click()
    await a.keyboard.press('ControlOrMeta+z')
    await bothShow(pair, FERRY, 'Now: Book the ferry on Friday')
    await bothShow(pair, PACK, `${packed}, and the tent`, `${packedAtBea}, and the tent`)
    await bothShow(pair, CALL, `${called} today`)

    // Bea may only view now: she reads the versions, and Restore says why it takes no press.
    await give(a, 'Can view')
    await expect(rowEditor(b, FERRY)).toHaveAttribute('contenteditable', 'false', { timeout: 15_000 })
    await openHistory(b, b.locator(`${MAIN} .hoist-title`))
    for (let older = 0; older < 10 && (await press(b, 'Older').isEnabled()); older++) {
      await press(b, 'Older').click()
      await expect(press(b, 'Close')).toBeEnabled()
    }
    await expect(detail(b)).toHaveText('Shared')
    expect(await rowText(b, FERRY)).toBe('Book the ferry')
    await expect(press(b, 'Restore')).toBeDisabled()
    await expect(press(b, 'Restore')).toHaveAttribute('title', 'You can only view this node.')
    await press(b, 'Close').click()
    await expect.poll(() => rowText(b, FERRY)).toBe('Now: Book the ferry on Friday')
  } finally {
    await pair.close()
  }
})

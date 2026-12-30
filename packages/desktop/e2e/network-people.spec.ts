// Sharing a node with a person (docs/plans/network-1-people.md, steps 1a.3, 1a.5 and 1a.6), end to end in two copies
// of the app: Ana names Bea by her handle, which leaves an invitation in Bea's inbox at the instance; Bea's Aleph reads
// it when she opens Network, she accepts it, and both write in the same rows; and Cai, with nothing set up, joins by an
// invitation link with a name alone. Each test starts an instance that gives handles, keeps the inboxes and runs the
// relay, and its copies (`network-support.ts`), and stops them after. Every name is invented.

import { expect, test } from '@playwright/test'
import { present } from '@aleph/shared'
import { NARROW, buttonOf, countOf, dialogOf, firstShare, group, member, squeezedRows, widen, withStand } from './network-support.js'
import {
  ANA,
  ANA_TREE,
  BEA,
  BEA_TREE,
  FERRY,
  MAIN,
  PASSPHRASE,
  SHARED_ROWS,
  TRIP,
  bound,
  closeShare,
  fillJoin,
  joined,
  keepClipboard,
  makeIdentity,
  rowText,
  shareTrip,
  showTrip,
  tripRow,
  typeAt,
} from './shared-node-support.js'
import { gotoSection } from './workspace.js'

test.describe('sharing with a person', () => {
  test.describe.configure({ timeout: 300_000 })

  test('Ana shares by handle, Bea accepts it in Network, and each reads what the other types', async () => {
    await withStand(async ({ open }) => {
      const anas = await open(ANA_TREE)
      const beas = await open(BEA_TREE)
      const [a, b] = [anas.page, beas.page]
      await makeIdentity(a)
      await makeIdentity(b)

      // Bea takes her handle with a Share… of her own, and shares nothing.
      await gotoSection(b, 'Notebook')
      await firstShare(b, b.locator(`${MAIN} .outline-item-row`, { hasText: 'Garden jobs' }).first(), 'Garden jobs', BEA, 'bea')
      await closeShare(b)
      // Network is the fifth in her sidebar, and on ⌘5 (backlog #2184).
      await b.keyboard.press('ControlOrMeta+5')
      await expect(group(b, 'With me')).toContainText('Nodes people share with you show here.')
      await expect(group(b, 'By me')).toContainText('Nodes you share show here.')
      await expect(countOf(b)).toHaveCount(0)
      // Her sidebar is hidden, so only its button can say that something came.
      await gotoSection(b, 'Notebook')
      await b.getByRole('button', { name: 'Hide sidebar' }).click()

      await showTrip(a)
      await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
      const field = dialogOf(a).getByLabel('Share with', { exact: true })
      // Typed, Bea shows under the field; Enter puts her in the list; and nothing leaves before the one Share.
      await expect(buttonOf(a, 'Done')).toBeEnabled()
      await field.fill('@bea')
      const offer = dialogOf(a).locator('.share-offer')
      await expect(offer).toContainText(BEA)
      await expect(offer).toContainText('First time sharing with them')
      await expect(buttonOf(a, 'Share')).toBeDisabled()
      await field.press('Enter')
      await expect(offer).toHaveCount(0)
      await expect(member(a, BEA)).toContainText('Not shared yet')
      // The field is empty again, with the caret drawn at its start.
      const caretAt = async () => present(await dialogOf(a).locator('.drawn-caret').boundingBox()).x - present(await field.boundingBox()).x
      await expect.poll(caretAt).toBeLessThan(12)
      expect(await a.evaluate(() => document.querySelectorAll('[data-shared-marks]').length), 'the node is Ana’s alone still').toBe(0)
      await buttonOf(a, 'Share').click()
      await expect(a.getByText(`Shared with ${BEA}`)).toBeVisible({ timeout: 15_000 })
      await expect(dialogOf(a)).toHaveCount(0)

      // Bea shares nothing yet, so no relay tells her Aleph: it reads her inbox as she opens Network, and every 30 seconds while it shows.
      await b.keyboard.press('ControlOrMeta+5')
      await expect(b.locator('.titlebar-dot')).toHaveCount(1, { timeout: 60_000 })
      await b.getByRole('button', { name: /Show sidebar/ }).click()
      await expect(countOf(b)).toHaveText('1')
      await expect(b.locator('.titlebar-dot')).toHaveCount(0)
      await gotoSection(b, 'Network')
      await expect(group(b, 'Requests')).toContainText('Trip plan')
      await expect(group(b, 'Requests')).toContainText(`${ANA} shared it with you. You can edit it.`)
      await expect(group(b, 'Requests')).toContainText('@ana@')
      await group(b, 'Requests').getByRole('button', { name: 'Accept', exact: true }).click()
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'], { timeout: 30_000 })
      await bound(b)
      await expect(countOf(b)).toHaveCount(0)
      await expect(b.locator('.shared-page-line')).toContainText(`${ANA} · can edit`)

      await bound(a)
      await typeAt(b, FERRY, 'Book the ferry'.length, ' on Friday')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry on Friday')
      await typeAt(a, FERRY, 'Book the ferry on Friday'.length, ', early')
      await expect.poll(() => rowText(b, FERRY)).toBe('Book the ferry on Friday, early')

      // Ana's list holds the node as a row a double click on its bullet opens, and Share… on the line over it says who has it.
      await gotoSection(a, 'Network')
      const entry = group(a, 'By me')
        .locator('.references-entry')
        .filter({ has: a.locator(`[data-row-block-id="${TRIP}"]`) })
      const row = entry.locator(`.outline-item-row[data-row-block-id="${TRIP}"]`)
      await expect(row).toHaveCount(1)
      await expect(group(a, 'By me')).not.toContainText(BEA)
      await entry.getByRole('button', { name: 'Share…', exact: true }).click()
      await expect(member(a, BEA)).toContainText('Can edit')
      await expect(member(a, BEA)).toContainText('@bea@')
      await closeShare(a)
      await row.locator('.outline-item-bullet').first().dblclick()
      await expect(a.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
      await expect(a.locator('.shared-page-line')).toHaveCount(0)

      // Bea's says whose it is, and opens it.
      await gotoSection(b, 'Network')
      await expect(group(b, 'With me')).toContainText(`${ANA} · can edit`)
      // Nothing with words stands beside a node's text, in a narrow window or a wide one (backlog #2190).
      for (const width of [NARROW, 1280]) {
        for (const ws of [anas, beas]) await widen(ws, width)
        await gotoSection(a, 'Network')
        for (const [page, list] of [
          [a, 'By me'],
          [b, 'With me'],
        ] as const) {
          await expect(group(page, list).locator('.outline-item-row')).toHaveCount(1)
          await expect.poll(() => squeezedRows(page), { message: `${list}, ${String(width)} px wide` }).toEqual([])
        }
      }
      await group(b, 'With me').locator('.outline-item-bullet').first().dblclick()
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
      await bound(b)
    })
  })

  test('someone with nothing set up joins by a link with a name alone, and writes', async () => {
    await withStand(async ({ open }) => {
      const { page: a } = await open(ANA_TREE)
      const { page: c } = await open(BEA_TREE)
      await makeIdentity(a)
      await keepClipboard(c)
      await showTrip(a)
      await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
      await closeShare(a)
      const link = await shareTrip(a, null)
      await closeShare(a)

      await fillJoin(c, link, 'Cai Rocha')
      // This copy's key store is the passphrase one, so it asks for that too.
      await dialogOf(c).getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
      await dialogOf(c).getByLabel('Type it again', { exact: true }).fill(PASSPHRASE)
      await buttonOf(c, 'Join').click()
      await joined(c)
      await expect(c.locator(`${MAIN} .block-editor-input[data-shared="bound"]`)).toHaveCount(SHARED_ROWS.length)
      await typeAt(c, FERRY, 'Book the ferry'.length, ' at noon')
      await expect.poll(() => rowText(a, FERRY)).toBe('Book the ferry at noon')
      await gotoSection(a, 'Network')
      await group(a, 'By me').getByRole('button', { name: 'Share…', exact: true }).click()
      await expect(member(a, 'Cai Rocha')).toContainText('Can edit')
    })
  })
})

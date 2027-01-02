// A node cloned into a shared one stays private to the others, and the Share window says so and shares it too
// (backlog #2410), between two apps. Ana's "Trip plan" holds clones of two other nodes of hers. With Cai in the node as
// well, who has no handle, the window says he can't be told and copies a link for him (#2261). Every name is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { heading } from '../test-support/org-headings.js'
import { buttonOf, dialogOf, group } from './network-support.js'
import {
  ANA_TREE,
  BEA,
  BEA_TREE,
  CAMPING,
  FERRY,
  MAIN,
  TRIP,
  closeShare,
  copied,
  joinTrip,
  setTheme,
  shareTrip,
  showTrip,
  tripRow,
  withPair,
} from './shared-node-support.js'
import { gotoSection } from './workspace.js'

const SONGS = '7a000000-0000-4000-8000-0000000000a1'
const placed = (title: string, id: string): string => `**** [[id:${id}][${title}]]\n`
/** "Trip plan" starts with a clone of "Camping list" and one of "Songs for the road", both nodes of Ana's beside it. */
const ANA_WITH_CLONES = `${ANA_TREE.replace(
  heading(4, 'Book the ferry', FERRY),
  (ferry) => `${placed('Camping list', CAMPING)}${placed('Songs for the road', SONGS)}${ferry}`,
)}${heading(3, 'Songs for the road', SONGS)}`

const TWO = `2 nodes inside aren’t shared with ${BEA}: Camping list and Songs for the road. They see “private node” in their place.`
const ONE = `1 node inside isn’t shared with ${BEA}: Camping list. They see “private node” in its place.`

async function openShareWindow(page: Page): Promise<void> {
  await tripRow(page).locator('.block-editor-input').first().click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Share Trip plan')
}

test('the Share window names a node cloned in that Bea doesn’t have, and its switch shares it with her', async () => {
  test.setTimeout(240_000)
  await withPair(
    async ({ a, b }) => {
      await showTrip(a)
      await openShareWindow(a)
      const inside = dialogOf(a).locator('.share-inside')
      await expect(inside.locator('p')).toHaveText(TWO)
      const offer = inside.getByRole('switch')
      await expect(offer).toHaveAccessibleName('Share them too')
      await expect(offer).toHaveAttribute('aria-checked', 'false')
      for (const theme of ['dark', 'light']) {
        await setTheme(a, theme)
        await dialogOf(a).screenshot({ path: test.info().outputPath(`share-inside-${theme}.png`) })
      }
      // The switch stands level with the middle of its words.
      const words = present(await inside.locator('.share-inside-offer > span').boundingBox())
      const knob = present(await offer.boundingBox())
      expect(Math.abs(words.y + words.height / 2 - (knob.y + knob.height / 2))).toBeLessThanOrEqual(0.75)

      // The count follows a clone taken out while the window is open.
      const rows = await invokeIn<Array<{ block: { id: string }; placement: { id: string } }>>(a, 'get_children', { parentId: TRIP })
      await invokeIn(a, 'remove_placement', { placementId: present(rows.find((row) => row.block.id === SONGS)).placement.id })
      await expect(inside.locator('p')).toHaveText(ONE)
      await expect(offer).toHaveAccessibleName('Share it with them too')

      // The words flip the switch too, and nothing is shared before the window's one button.
      await inside.locator('.share-inside-offer > span').click()
      await expect(offer).toHaveAttribute('aria-checked', 'true')
      await buttonOf(a, 'Share').click()
      await expect(a.getByText(`Shared Camping list with ${BEA}`)).toBeVisible({ timeout: 20_000 })
      await expect(dialogOf(a)).toHaveCount(0)

      await gotoSection(b, 'Network')
      // It waits for her word in Network, and once she opens it, it stands in the trip plan where its grey row was.
      const waiting = group(b, 'With me').locator('.network-request', { hasText: 'Camping list' })
      await waiting.getByRole('button', { name: 'Open', exact: true }).click({ timeout: 30_000 })
      await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Camping list'], { timeout: 30_000 })
      const under = async () => (await invokeIn<Array<{ block: { content: string } }>>(b, 'get_children', { parentId: TRIP })).map((row) => row.block.content)
      await expect.poll(under).toContain('Camping list')
      await openShareWindow(a)
      await expect(inside).toHaveCount(0)
      await closeShare(a)
    },
    { anaTree: ANA_WITH_CLONES, beaHandle: 'bea' },
  )
})

test('the Share window says Cai, who has no handle, can’t be told, copies a link for him and shares with Bea alone', async () => {
  test.setTimeout(240_000)
  await withPair(
    async ({ a, third }) => {
      const { page: c } = await third(BEA_TREE)
      await showTrip(a)
      const link = await shareTrip(a, null)
      await closeShare(a)
      await joinTrip(c, link, 'Cai Rocha')
      await showTrip(a)
      await openShareWindow(a)

      const inside = dialogOf(a).locator('.share-inside')
      const untold = inside.locator('.share-inside-untold')
      await expect(untold.locator('p')).toHaveText('Aleph can’t tell Cai Rocha about Camping list and Songs for the road, because they have no handle.', {
        timeout: 30_000,
      })
      const offer = inside.getByRole('switch')
      await expect(offer).toHaveAccessibleName(`Share Camping list and Songs for the road with ${BEA} too`)
      for (const theme of ['dark', 'light']) {
        await setTheme(a, theme)
        await dialogOf(a).screenshot({ path: test.info().outputPath(`share-untold-${theme}.png`) })
      }

      await buttonOf(a, 'Copy invitation link to Camping list').click()
      await expect(a.getByText('Invitation link copied').last()).toBeVisible({ timeout: 20_000 })
      await expect.poll(() => copied(a)).not.toBe(link)
      expect((await copied(a)).startsWith('aleph://join?')).toBe(true)
      // The window stays, and the switch still shares with Bea, who alone can be told.
      await offer.click()
      await buttonOf(a, 'Share').click()
      await expect(a.getByText(`Shared Camping list and Songs for the road with ${BEA}`, { exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(dialogOf(a)).toHaveCount(0)
    },
    { anaTree: ANA_WITH_CLONES, beaHandle: 'bea' },
  )
})

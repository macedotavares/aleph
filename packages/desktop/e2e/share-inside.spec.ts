// A node cloned into a shared one stays private to the others, and the Share window says so and shares it too
// (backlog #2410), between two apps. Ana's "Trip plan" holds a clone of her "Camping list". Every name is invented.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { present } from '@aleph/shared'
import { invokeIn } from '../test-support/in-app.js'
import { heading } from '../test-support/org-headings.js'
import { buttonOf, dialogOf, group } from './network-support.js'
import { ANA_TREE, BEA, CAMPING, TRIP, closeShare, setTheme, showTrip, tripRow, withPair } from './shared-node-support.js'
import { gotoSection } from './workspace.js'

const CAMPING_HEADING = heading(3, 'Camping list', CAMPING)
/** Ana's own place of "Camping list" comes first, so its heading is there and its place in "Trip plan" is a clone. */
const ANA_WITH_A_CLONE = `${ANA_TREE.replace(CAMPING_HEADING, '').replace(
  heading(3, 'Trip plan', TRIP),
  `${CAMPING_HEADING}${heading(3, 'Trip plan', TRIP)}`,
)}**** [[id:${CAMPING}][Camping list]]\n`

const LINE = `1 node inside isn’t shared with ${BEA}: Camping list. They see “private node” in its place.`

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
      await expect(inside.locator('p')).toHaveText(LINE)
      const offer = inside.getByRole('switch', { name: 'Share it with them too' })
      await expect(offer).toHaveAttribute('aria-checked', 'false')
      for (const theme of ['dark', 'light']) {
        await setTheme(a, theme)
        await dialogOf(a).screenshot({ path: test.info().outputPath(`share-inside-${theme}.png`) })
      }
      // The switch stands level with the middle of its words.
      const words = present(await inside.locator('.share-inside-offer > span').boundingBox())
      const knob = present(await offer.boundingBox())
      expect(Math.abs(words.y + words.height / 2 - (knob.y + knob.height / 2))).toBeLessThanOrEqual(0.75)

      // The line goes when the clone is taken out while the window is open, and comes back with it.
      const places = await invokeIn<Array<{ block: { id: string }; placement: { id: string; position: string } }>>(a, 'get_children', { parentId: TRIP })
      const clone = present(places.find((row) => row.block.id === CAMPING)).placement
      await invokeIn(a, 'remove_placement', { placementId: clone.id })
      await expect(inside).toHaveCount(0)
      await invokeIn(a, 'create_placement', { blockId: CAMPING, parentId: TRIP, position: clone.position })
      await expect(inside.locator('p')).toHaveText(LINE)

      // The words flip the switch too, and nothing is shared before the window's one button.
      await inside.locator('.share-inside-offer > span').click()
      await expect(offer).toHaveAttribute('aria-checked', 'true')
      await buttonOf(a, 'Share').click()
      await expect(a.getByText(`Shared Camping list with ${BEA}`)).toBeVisible({ timeout: 20_000 })
      await expect(dialogOf(a)).toHaveCount(0)

      await gotoSection(b, 'Network')
      await expect(group(b, 'With me').locator('.outline-item-row', { hasText: 'Camping list' }).first()).toBeVisible({ timeout: 30_000 })
      await openShareWindow(a)
      await expect(inside).toHaveCount(0)
      await closeShare(a)
    },
    { anaTree: ANA_WITH_A_CLONE, beaHandle: 'bea' },
  )
})

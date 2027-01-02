// Everyone can view beside people, in the one Share window
// (docs/plans/network-2-links.md, 2a step 4), on an instance that runs the
// relay too: a node shared with people by link can be everyone's as well, a
// node inside a public one that is shared separately is left out of its page
// and named before the press, and the window's words stand on one line with the
// choice beside them, in both themes. While readers are behind, the node's
// globe is filled on its row, on its page, on a page inside it and in
// Network's By me (step 5), with no words beside it. Every name and text is invented.
//
//   env -u ELECTRON_RUN_AS_NODE E2E_APP=<a release build> \
//     npx playwright test e2e/publish-people.spec.ts

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { centreBelow, elementInk, inkIn, textInk } from './ink.js'
import { buttonOf, dialogOf, firstShare, withStand } from './network-support.js'
import { MAIN, copied, keepClipboard, makeIdentity, setTheme } from './shared-node-support.js'
import { lineEndKey } from './line-keys.js'
import { gotoSection } from './workspace.js'

const SUMMER = '7b000000-0000-4000-8000-000000000001'
const TRIP = '7b000000-0000-4000-8000-000000000002'
const FERRY = '7b000000-0000-4000-8000-000000000003'
const GARDEN = '7b000000-0000-4000-8000-000000000004'

const row = (stars: string, id: string, text: string): string => `${stars} ${text}\n:PROPERTIES:\n:ID: ${id}\n:END:\n`
const TREE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
${row('**', '00000000-0000-0000-0000-000000000008', 'Notebook')}${row('***', SUMMER, 'Summer')}${row('****', TRIP, 'Trip plan')}${row('*****', FERRY, 'Book the ferry')}${row('****', GARDEN, 'Water the garden')}`

const rowIn = (page: Page, id: string): Locator => page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"]`).first()
const everyone = (page: Page): Locator => dialogOf(page).getByRole('combobox', { name: 'Everyone else', exact: true })

async function share(page: Page, id: string, title: string): Promise<void> {
  await rowIn(page, id).locator('.block-editor-input').first().click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(dialogOf(page).locator('.confirm-title')).toHaveText(`Share ${title}`)
}

test('a node shared with people can be everyone’s too, and one shared separately inside a public node is left out of its page', async () => {
  await withStand(async ({ open, relay }) => {
    const { page } = await open(TREE)
    const read = async (id: string) => {
      const answer = await fetch(`http://${relay.domain}/@ana/${id}`)
      return { status: answer.status, text: await answer.text() }
    }
    await keepClipboard(page)
    await makeIdentity(page)
    await gotoSection(page, 'Notebook')
    await rowIn(page, SUMMER).waitFor()
    if ((await rowIn(page, TRIP).count()) === 0) await rowIn(page, SUMMER).locator('.outline-item-toggle').first().click()

    // "Trip plan" is shared by an invitation link, with nobody else.
    await firstShare(page, rowIn(page, TRIP), 'Trip plan', 'Ana Lima', 'ana')
    await buttonOf(page, 'Copy invitation link').click()
    await expect(page.getByText('Invitation link copied')).toBeVisible({ timeout: 15_000 })
    expect(await copied(page)).toMatch(/^aleph:\/\/join\?/)
    await expect(everyone(page)).toHaveValue('no-one')
    await buttonOf(page, 'Done').click()

    // "Summer" holds it, and goes public without it.
    await share(page, SUMMER, 'Summer')
    await everyone(page).selectOption('everyone')
    await expect(dialogOf(page)).toContainText('so readers won’t see it: Trip plan.')
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme)
      const box = present(await everyone(page).boundingBox())
      // Inside the border and short of the arrow, the choice's own words are all the ink there is; both lines run from an E to a y.
      const words = present(await inkIn(page, { x: box.x + 4, y: box.y + 3, width: box.width - 36, height: box.height - 6 }))
      const off = centreBelow(await textInk(page, dialogOf(page).locator('.share-everyone-choice'), 'Everyone else'), words)
      console.log(`Everyone else beside its choice, ${theme}: ${off.toFixed(2)}px`)
      expect(Math.abs(off), theme).toBeLessThanOrEqual(0.75)
      if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/everyone-${theme}.png` })
    }
    await buttonOf(page, 'Share').click()
    await expect(dialogOf(page)).toHaveCount(0, { timeout: 15_000 })
    const summer = await read(SUMMER)
    expect(summer.status).toBe(200)
    expect(summer.text).toContain('Water the garden')
    expect(summer.text).not.toContain('Trip plan')
    expect(summer.text).not.toContain('Book the ferry')
    expect((await read(TRIP)).status).toBe(404)

    // "Trip plan" goes public from its own window, its people as they were.
    await share(page, TRIP, 'Trip plan')
    await everyone(page).selectOption('everyone')
    await buttonOf(page, 'Share').click()
    await expect(dialogOf(page)).toHaveCount(0, { timeout: 15_000 })
    expect((await read(TRIP)).text).toContain('Book the ferry')
    await share(page, TRIP, 'Trip plan')
    await expect(everyone(page)).toHaveValue('everyone')
    await expect(dialogOf(page)).toContainText('Readers have your latest version.', { timeout: 15_000 })
    // The words of Copy link start where the address does.
    const left = async (el: Locator) =>
      present(
        await el.evaluate((node) => {
          const range = document.createRange()
          range.selectNodeContents(node)
          return range.getBoundingClientRect().left
        }),
      )
    // The window grows in as it opens, so the two are read until it stands still.
    await expect
      .poll(async () => Math.abs((await left(buttonOf(page, 'Copy link'))) - (await left(dialogOf(page).locator('.publish-address')))))
      .toBeLessThanOrEqual(0.75)
    if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/public-dark.png` })
    await buttonOf(page, 'Done').click()
    await setTheme(page, 'light')

    // A word typed inside: the globe of "Trip plan" fills, on its row, on its page and on the page inside it, with no words beside it (#2231).
    const filled = (within: Locator): Locator => within.locator('.published-mark.is-changed')
    await expect(filled(rowIn(page, TRIP))).toHaveCount(0)
    if ((await rowIn(page, FERRY).count()) === 0) await rowIn(page, TRIP).locator('.outline-item-toggle').first().click()
    await rowIn(page, FERRY).locator('.block-editor-input').click()
    await page.keyboard.press(lineEndKey)
    await page.keyboard.type(' at noon')
    await expect(filled(rowIn(page, TRIP))).toBeVisible({ timeout: 15_000 })
    await expect(filled(rowIn(page, TRIP))).toHaveAttribute('title', /Readers don’t have your latest changes yet/)
    await expect(page.getByText('Release changes')).toHaveCount(0)
    if (process.env['SHOTS'] !== undefined)
      for (const theme of ['light', 'dark']) {
        await setTheme(page, theme)
        await page.screenshot({ path: `${process.env['SHOTS']}/behind-row-${theme}.png` })
      }
    await setTheme(page, 'light')

    // By me lists both, once each, and says how readers stand.
    await gotoSection(page, 'Network')
    const byMe = page.getByRole('region', { name: 'By me', exact: true })
    await expect(byMe.locator('.references-entry')).toHaveCount(2)
    await expect(byMe.locator('.references-entry', { hasText: 'Trip plan' }).locator('.references-entry-about')).toContainText('Everyone can view')
    await expect(filled(byMe.locator('.references-entry', { hasText: 'Trip plan' }))).toBeVisible()
    if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/by-me.png` })

    // Its page says it under the title, and the page of a row inside it at the end of the path.
    await byMe.locator('.references-entry', { hasText: 'Trip plan' }).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
    await expect(page.locator(`${MAIN} .shared-page-line`)).toContainText('Everyone can view')
    await expect(page.locator(`${MAIN} .shared-page-line`)).not.toContainText('Release changes')
    await expect(filled(page.locator(`${MAIN} .hoist-title-morph`))).toBeVisible()
    // "Summer" above it is behind too, and this page speaks for itself alone.
    await expect(filled(page.locator(`${MAIN} .sticky-trail`))).toHaveCount(0)
    if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/behind-page.png` })
    await rowIn(page, FERRY).waitFor()
    await rowIn(page, FERRY).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator(`${MAIN} .hoist-title`)).toHaveText(['Book the ferry at noon'])
    const onPath = filled(page.locator(`${MAIN} .sticky-trail`))
    await expect(onPath).toBeVisible()
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme)
      await page.mouse.move(5, 5)
      // "T" of Trip plan, a capital on the path's line.
      const off = centreBelow(await textInk(page, page.locator(`${MAIN} .sticky-trail .crumbs`), 'T'), await elementInk(page, onPath))
      console.log(`the filled globe beside the path, ${theme}: ${off.toFixed(2)}px`)
      expect(Math.abs(off), theme).toBeLessThanOrEqual(0.75)
    }
    await setTheme(page, 'light')
    // Right after the crumb of the node it is about.
    const crumb = present(await page.locator(`${MAIN} .sticky-trail .crumb`, { hasText: 'Trip plan' }).boundingBox())
    const globe = present(await onPath.boundingBox())
    expect(globe.x - crumb.x - crumb.width).toBeGreaterThanOrEqual(0)
    expect(globe.x - crumb.x - crumb.width).toBeLessThanOrEqual(8)
    if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/behind-path.png` })

    // A press opens the node's Share window, and the globe goes with the release.
    await onPath.click()
    await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Share Trip plan')
    await buttonOf(page, 'Release changes').click()
    await expect(dialogOf(page)).toContainText('Readers have your latest version.', { timeout: 15_000 })
    await buttonOf(page, 'Done').click()
    await expect(onPath).toHaveCount(0)
    expect((await read(TRIP)).text).toContain('Book the ferry at noon')
  })
})

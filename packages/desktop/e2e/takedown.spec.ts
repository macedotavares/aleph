// The operator takes a public node down (docs/plans/takedown.md), on an
// instance that runs as the one on the internet does: the order is the command
// the operator gives on the server. The node's page says who took it down and
// not why, its author's Aleph says both and offers no release, and the node is
// public again once it is let back. Every name and text is invented.
//
//   env -u ELECTRON_RUN_AS_NODE E2E_APP=<a release build> \
//     npx playwright test e2e/takedown.spec.ts

import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { centreBelow, inkIn, textInk } from './ink.js'
import { buttonOf, dialogOf, firstShare, group, squeezedRows, withStand } from './network-support.js'
import { MAIN, makeIdentity, setTheme } from './shared-node-support.js'
import { gotoSection } from './workspace.js'

const TRIP = '7c000000-0000-4000-8000-000000000001'
const FERRY = '7c000000-0000-4000-8000-000000000002'
const WHY = 'It lists where people live.'

const row = (stars: string, id: string, text: string): string => `${stars} ${text}\n:PROPERTIES:\n:ID: ${id}\n:END:\n`
const TREE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:END:
${row('**', '00000000-0000-0000-0000-000000000008', 'Notebook')}${row('***', TRIP, '2027')}${row('****', FERRY, 'Book the ferry')}`

const rowIn = (page: Page, id: string): Locator => page.locator(`${MAIN} .outline-item-row[data-row-block-id="${id}"]`).first()
const everyone = (page: Page): Locator => dialogOf(page).getByRole('combobox', { name: 'Everyone else', exact: true })
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env['SHOTS'] !== undefined) await page.screenshot({ path: `${process.env['SHOTS']}/${name}.png` })
}

test('a node the operator took down says so at its address and to its author, and comes back once it is let back', async () => {
  await withStand(async ({ open, relay }) => {
    const { page } = await open(TREE)
    const address = `http://${relay.domain}/@ana/${TRIP}`
    const read = async (at = address) => {
      const answer = await fetch(at)
      return { status: answer.status, text: await answer.text() }
    }
    const down = `Taken down by ${relay.domain}. Nobody can open it there.`
    await makeIdentity(page)
    await gotoSection(page, 'Notebook')
    await rowIn(page, TRIP).waitFor()
    await firstShare(page, rowIn(page, TRIP), '2027', 'Ana Lima', 'ana')
    await everyone(page).selectOption('everyone')
    await buttonOf(page, 'Share').click()
    await expect(dialogOf(page)).toHaveCount(0, { timeout: 15_000 })
    expect((await read()).text).toContain('Book the ferry')

    relay.order('takedown', address, '--reason', WHY, '--note', 'Told of it by mail.')
    for (const at of [address, `http://${relay.domain}/@ana/${FERRY}`]) {
      const gone = await read(at)
      expect(gone.status).toBe(403)
      expect(gone.text).toContain('This node isn’t available.')
      expect(gone.text).toContain(`${relay.domain} took it down on`)
      expect(gone.text).not.toContain('Book the ferry')
      expect(gone.text).not.toContain(WHY)
    }

    // The Share window reads the instance as it opens.
    const mark = rowIn(page, TRIP).locator('.published-mark')
    await mark.click()
    await expect(dialogOf(page)).toContainText(`${relay.domain} took this node down on`, { timeout: 15_000 })
    await expect(dialogOf(page)).toContainText(`Its operator wrote: “${WHY}”`)
    await expect(dialogOf(page)).toContainText('You can’t release it again until they let it back.')
    await expect(dialogOf(page)).not.toContainText(address)
    await expect(buttonOf(page, 'Release changes')).toHaveCount(0)
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme)
      await shot(page, `down-window-${theme}`)
    }
    await buttonOf(page, 'Done').click()
    await expect(dialogOf(page)).toHaveCount(0)

    // Its row says so after its text, and the crossed-out globe stands on the text's line.
    const words = rowIn(page, TRIP).getByRole('button', { name: 'Taken down…', exact: true })
    await expect(words).toBeVisible()
    await expect(mark).toHaveAttribute('title', down)
    expect(await squeezedRows(page)).toEqual([])
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme)
      await page.mouse.move(5, 5)
      // The globe stands where the ordinary one does and its badge hangs below, so the globe's side clear of the badge is read: its left 6 of 16px.
      const box = present(await mark.locator('svg').boundingBox())
      const globe = present(await inkIn(page, { x: box.x, y: box.y, width: 6, height: box.height }))
      const off = centreBelow(await textInk(page, rowIn(page, TRIP), '2027'), globe)
      console.log(`the crossed-out globe beside the row's text, ${theme}: ${off.toFixed(2)}px`)
      expect(Math.abs(off), theme).toBeLessThanOrEqual(0.75)
      await shot(page, `down-row-${theme}`)
    }
    await words.click()
    await expect(dialogOf(page).locator('.confirm-title')).toHaveText('Share 2027')
    await buttonOf(page, 'Done').click()

    await gotoSection(page, 'Network')
    await expect(group(page, 'By me')).toContainText(`Taken down by ${relay.domain}`)
    await shot(page, 'down-network')
    await gotoSection(page, 'Notebook')

    relay.order('let-back', address)
    expect((await read()).text).toContain('Book the ferry')
    await mark.click()
    await expect(dialogOf(page)).toContainText('Readers have your latest version.', { timeout: 15_000 })
    await buttonOf(page, 'Done').click()
    await expect(words).toHaveCount(0)
    await expect(mark).toHaveAttribute('title', 'Everyone can view this')
  })
})

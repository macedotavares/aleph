// A node's private link opened in someone else's Aleph (docs/plans/network-2-links.md, 2b), on an instance that runs
// the relay too. Bea, with nothing set up, opens the address the link's page gives Aleph while Ana's Aleph is closed: she
// gives a name, and she types in the node. Ana reads it once she opens hers. Then what a paste on a row, a paste in a
// sentence and a drop do with the link, and what Join says of a link that is for reading and of one that was closed.
// Every name and text is invented.
//
//   env -u ELECTRON_RUN_AS_NODE E2E_APP=<a release build> \
//     npx playwright test e2e/private-link-open.spec.ts

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { alephLinkTo } from '@aleph/shared'
import { UNLOCK } from '../src/lib/network-words.js'
import { LINK_LABEL, LINK_PLACEHOLDER, joinedToast } from '../src/lib/sharing-words.js'
import { centreBelow, textInk } from './ink.js'
import { lineEndKey } from './line-keys.js'
import { buttonOf, dialogOf, firstShare, withStand } from './network-support.js'
import {
  ANA,
  ANA_TREE,
  BEA,
  BEA_TREE,
  FERRY,
  GARDEN,
  MAIN,
  PASSPHRASE,
  TRIP,
  copied,
  editorOf,
  indexed,
  joined,
  makeIdentity,
  notebookRoot,
  openTrip,
  rowEditor,
  setTheme,
  showTrip,
  tripRow,
  typeAt,
  unlockKey,
} from './shared-node-support.js'
import { gotoSection, type Workspace } from './workspace.js'

const WITHIN = 20_000

async function shot(page: Page, name: string): Promise<void> {
  if (process.env['SHOTS'] === undefined) return
  for (const theme of ['dark', 'light']) {
    await setTheme(page, theme)
    await page.screenshot({ path: `${process.env['SHOTS']}/open-link-${name}-${theme}.png` })
  }
}

/** Ana's node opened to `to` by its link from the Share window, and the link it copies. */
async function linkOf(page: Page, to: 'link-edit' | 'link-view'): Promise<string> {
  await dialogOf(page).getByRole('combobox', { name: 'Everyone else', exact: true }).selectOption(to)
  await buttonOf(page, 'Copy link').click()
  await expect(page.getByText(`Link copied. Anyone with it can ${to === 'link-edit' ? 'edit' : 'view'}.`)).toBeVisible({ timeout: WITHIN })
  await buttonOf(page, 'Done').click()
  await expect(dialogOf(page)).toHaveCount(0, { timeout: WITHIN })
  return copied(page)
}

/** The system hands Aleph the address the page's "Open in Aleph" has. */
const fromPage = (ws: Workspace, link: string): Promise<unknown> =>
  ws.app.evaluate(({ app }, url) => app.emit('open-url', { preventDefault: () => undefined }, url), alephLinkTo(link))

/** `text` pasted where the caret is, without writing it to this computer's clipboard. */
const paste = (page: Page, text: string): Promise<void> =>
  page.evaluate((value) => {
    const data = new DataTransfer()
    data.setData('text/plain', value)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)

/** `link` dropped on the page, where no text is. */
const drop = (page: Page, link: string): Promise<void> =>
  page.locator(MAIN).evaluate((el, value) => {
    const data = new DataTransfer()
    data.setData('text/uri-list', value)
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
  }, link)

const field = (page: Page) => dialogOf(page).getByPlaceholder(LINK_PLACEHOLDER)

/** An empty row after Bea's own, with the caret in it. */
async function emptyRow(page: Page): Promise<void> {
  await editorOf(page, GARDEN).click()
  await page.keyboard.press(lineEndKey)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent.replace(/\u200B/g, ''))).toBe('')
}

test('a second person opens an edit link from its page while the owner’s Aleph is closed, and types in the node', async () => {
  test.setTimeout(180_000)
  await withStand(async ({ open }) => {
    const ana = await open(ANA_TREE)
    await makeIdentity(ana.page)
    await showTrip(ana.page)
    await firstShare(ana.page, tripRow(ana.page), 'Trip plan', ANA, 'ana')
    const link = await linkOf(ana.page, 'link-edit')
    const bea = await open(BEA_TREE)
    const b = bea.page

    await ana.relaunch(async () => {
      // Nothing is set up here, and nothing is joined until Bea says so.
      await fromPage(bea, link)
      await expect(field(b)).toHaveValue(link)
      await dialogOf(b).getByLabel('Your name, as others see it').fill(BEA)
      await dialogOf(b).getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
      await dialogOf(b).getByLabel('Type it again', { exact: true }).fill(PASSPHRASE)
      await shot(b, 'join')
      await buttonOf(b, 'Join').click()
      await joined(b)
      await shot(b, 'landed')
      await typeAt(b, FERRY, 'Book the ferry'.length, ' for two')
      await expect.poll(() => indexed(b, FERRY)).toBe('Book the ferry for two')
    })

    // Ana opens hers: what Bea typed is there, and so is Bea, by the name she gave.
    const a = ana.page
    await unlockKey(a)
    await expect.poll(() => indexed(a, FERRY), { timeout: WITHIN }).toBe('Book the ferry for two')
    await showTrip(a)
    await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
    await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
    await expect(dialogOf(a).locator('.share-person', { hasText: BEA })).toContainText('Came by the link')
    await buttonOf(a, 'Done').click()

    // The link leads to the node that is here now: from its page, pasted alone on an empty row, and dropped on a page.
    await notebookRoot(b)
    await fromPage(bea, link)
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
    await notebookRoot(b)
    await emptyRow(b)
    await paste(b, link)
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
    await expect(dialogOf(b)).toHaveCount(0)
    // And from Network's field for a link, at Enter.
    await gotoSection(b, 'Network')
    const pasted = b.getByRole('region', { name: 'With me' }).getByRole('textbox', { name: LINK_LABEL })
    await pasted.fill(link)
    await pasted.press('Enter')
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])
    await notebookRoot(b)
    await drop(b, link)
    await expect(b.locator(`${MAIN} .hoist-title`)).toHaveText(['Trip plan'])

    // In a sentence it is text, which Bea may want to keep.
    await notebookRoot(b)
    await editorOf(b, GARDEN).click()
    await b.keyboard.press(lineEndKey)
    await paste(b, ` and ${link}`)
    await expect.poll(() => indexed(b, GARDEN)).toContain(`/@ana/${TRIP}`)
    await expect(dialogOf(b)).toHaveCount(0)

    // The node is there after a restart, and takes more.
    await bea.relaunch()
    await gotoSection(bea.page, 'Network')
    await bea.page.getByRole('button', { name: UNLOCK.button, exact: true }).click()
    await dialogOf(bea.page).getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE)
    await buttonOf(bea.page, 'Unlock').click()
    await expect(dialogOf(bea.page)).toHaveCount(0)
    await openTrip(bea.page)
    await expect(rowEditor(bea.page, FERRY)).toHaveText('Book the ferry for two')
  })
})

test('a link for reading offers the browser, and one that was closed says whose node it is', async () => {
  test.setTimeout(180_000)
  await withStand(async ({ open, relay }) => {
    const ana = await open(ANA_TREE)
    const a = ana.page
    await makeIdentity(a)
    await showTrip(a)
    await firstShare(a, tripRow(a), 'Trip plan', ANA, 'ana')
    const link = await linkOf(a, 'link-view')
    const bea = await open(BEA_TREE)
    const b = bea.page
    await makeIdentity(b)

    // Pasted on an empty row, it opens Join and stays out of the row.
    await gotoSection(b, 'Notebook')
    await emptyRow(b)
    await paste(b, link)
    await expect(field(b)).toHaveValue(link)
    await expect(b.locator('.block-editor-input', { hasText: '/@ana/' })).toHaveCount(0)
    await dialogOf(b).getByLabel('Your name, as others see it').fill(BEA)
    await buttonOf(b, 'Join').click()
    const said = dialogOf(b).getByRole('alert')
    await expect(said).toHaveText(`This link is for reading. You can read the node in your browser, or ask ${ANA} to let you edit it.`, { timeout: WITHIN })
    await expect(buttonOf(b, 'Open in browser')).toBeVisible()
    await shot(b, 'reading')
    // The three buttons' words stand on one line.
    for (const theme of ['dark', 'light']) {
      await setTheme(b, theme)
      const off = centreBelow(await textInk(b, buttonOf(b, 'Open in browser'), 'O'), await textInk(b, buttonOf(b, 'Close'), 'C'))
      expect(Math.abs(off), `Open in browser stands ${off.toFixed(2)} px off Close in the ${theme} theme`).toBeLessThanOrEqual(0.75)
    }

    // Ana closes it: the same link names her, and opens nothing.
    await tripRow(a).locator('.block-editor-input').first().click({ button: 'right' })
    await a.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
    await dialogOf(a).getByRole('combobox', { name: 'Everyone else', exact: true }).selectOption('people')
    await buttonOf(a, 'Done').click()
    await expect(a.getByText('The link no longer opens “Trip plan”')).toBeVisible({ timeout: WITHIN })
    await buttonOf(b, 'Join').click()
    await expect(said).toHaveText(`Only the people ${ANA} chose can open this node, or ${ANA} no longer shares it. Ask them to share it with you.`, {
      timeout: WITHIN,
    })
    await expect(buttonOf(b, 'Open in browser')).toHaveCount(0)
    await shot(b, 'closed')

    // A join that waits for its relay, and one that was refused meanwhile, as the main process lists them.
    await bea.app.evaluate(({ BrowserWindow }, relayUrl) => {
      const made = { relay: relayUrl, requested_at: '2026-12-26T09:00:00Z', byLink: true, inviter: 'Ana Lima' }
      const joins = [
        { ...made, room: 'a'.repeat(64), state: 'waiting' },
        { ...made, room: 'b'.repeat(64), state: 'closed' },
      ]
      BrowserWindow.getAllWindows()[0]?.webContents.send('sharing:changed', { nodes: [], joins, requests: [], people: [], ended: [] })
    }, `ws://${relay.domain}/v1/relay`)
    await field(b).fill('')
    await expect(buttonOf(b, 'Stop waiting')).toBeVisible()
    await shot(b, 'waiting')
    await expect(b.getByText(joinedToast('Trip plan', ANA))).toHaveCount(0)
  })
})

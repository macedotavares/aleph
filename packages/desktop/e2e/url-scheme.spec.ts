// aleph://id/<uuid> opens a node (the answer of 2026-10-08: the first part
// of the API, read-only). macOS hands the link to the running app as an
// open-url event; the main process gives the window the block, which opens
// it as a link would. "Copy link" on a row's menu writes such a link.

import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'

const DUNE = 'us000000-0000-4000-a000-000000000001'
const ROW = 'us000000-0000-4000-a000-000000000002'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Read [[id:${DUNE}][Dune]] next
${drawer(ROW)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Dune
${drawer(DUNE)}`

// backlog #2429: a page counts as loading while a frame inside it loads, so the link was kept for a window already up.
test('a link opens its node while a web embed on the page is still loading', async () => {
  const ws = await launchWith(ORG)
  const { page, app } = ws
  try {
    await gotoSection(page, 'Notebook')
    // The player's page is asked for and never answered, so its frame stays loading and nothing reaches the network.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.webContents.session.webRequest.onBeforeRequest({ urls: ['https://www.youtube-nocookie.com/*'] }, () => undefined)
    })
    await page.evaluate(() => {
      const player = document.createElement('iframe')
      player.src = 'https://www.youtube-nocookie.com/embed/none'
      document.body.append(player)
    })
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.isLoading())).toBe(true)

    await app.evaluate(({ app: electronApp }, url) => {
      electronApp.emit('open-url', { preventDefault: () => undefined }, url)
    }, `aleph://id/${DUNE}`)
    await expect(page.locator('.hoist-title')).toHaveText('Dune')
  } finally {
    await ws.close()
  }
})

test('an aleph://id link opens the node; a link to nothing opens nothing; Copy link writes one', async () => {
  const ws = await launchWith(ORG)
  const { page, app } = ws
  try {
    await gotoSection(page, 'Notebook')
    // The file once the load's own save is through: the links must leave it so.
    await page.waitForTimeout(1500)
    const before = workspaceText(ws.dir)
    const openUrl = (url: string) => app.evaluate(({ app: electronApp }, url) => {
      electronApp.emit('open-url', { preventDefault() { /* a stand-in event: there is no default to prevent */ } }, url)
    }, url)

    // The link, as macOS delivers it to the running app.
    await openUrl(`aleph://id/${DUNE}`)
    await expect(page.locator('.hoist-title')).toHaveText('Dune')

    // A link to no block, or of another shape, opens nothing.
    await openUrl('aleph://id/00000000-0000-4000-a000-00000000dead')
    await openUrl(`aleph://open/${DUNE}`)
    await page.waitForTimeout(500)
    await expect(page.locator('.hoist-title')).toHaveText('Dune')

    // Copy link, on the row's menu.
    await gotoSection(page, 'Notebook')
    await page.locator('.block-editor-input', { hasText: 'Read' }).first().click({ button: 'right' })
    await page.locator('.block-context-menu-item', { hasText: 'Copy link' }).click()
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(`aleph://id/${ROW}`)
    // And it opens the row's page.
    await openUrl(`aleph://id/${ROW}`)
    await expect(page.locator('.hoist-title')).toHaveText('Read Dune next')
    // Nothing was written.
    await page.waitForTimeout(1500)
    expect(workspaceText(ws.dir)).toBe(before)
  } finally {
    await ws.close()
  }
})

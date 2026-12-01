// Cmd+click on a web link opens it in the browser wherever a web link shows,
// a page you have opened (hoisted) included: a link in one of its rows, and a
// link that is the page's own title, which is written in the title's line
// and not in a row (the backlog's "Cmd+Click on hoisted weblink"). The same
// press on a node's link still opens a new tab, and a plain press opens
// nothing.

import { expect, test, type Page } from '@playwright/test'
import { gotoSection, launchWith, type Workspace } from './workspace.js'

const STAMP = '[2026-11-22 Sun 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const PAGE = 'hw000000-0000-4000-a000-000000000001'
const BARE = 'hw000000-0000-4000-a000-000000000003'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** read [[https://example.com/k][the kept page]] now
${drawer(PAGE)}**** see [[https://example.com/a][the site]] here
${drawer('hw000000-0000-4000-a000-000000000002')}*** https://example.com/bare
${drawer(BARE)}`

async function fakeBrowser(ws: Workspace) {
  await ws.app.evaluate(({ shell }) => {
    const opened: string[] = []
    ;(globalThis as { __opened?: string[] }).__opened = opened
    shell.openExternal = async (url: string) => {
      opened.push(url)
    }
  })
  return () => ws.app.evaluate(() => (globalThis as { __opened?: string[] }).__opened ?? [])
}

const main = '.app-main:not(.app-main--side)'

/** Opens a row's page by a double click on its bullet. */
async function hoist(page: Page, id: string, title: string) {
  await page.locator(`${main} .outline-item-row[data-row-block-id="${id}"] .outline-item-bullet`).first().dblclick()
  await expect(page.locator(`${main} .hoist-title`)).toHaveText([title])
}

test('Cmd+click on a web link in a page you have opened opens it, in a row and in the title', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    const opened = await fakeBrowser(ws)
    await gotoSection(page, 'Notebook')
    await hoist(page, PAGE, 'read the kept page now')
    const tabs = page.locator('.titlebar-tab')
    const tabCount = await tabs.count()

    // A link in one of the page's rows.
    await page.locator(`${main} .outline-item-row .web-link`).first().click({ modifiers: ['ControlOrMeta'] })
    await expect.poll(opened).toEqual(['https://example.com/a'])

    // A link that is the page's own title.
    const titleLink = page.locator(`${main} .hoist-title .web-link`)
    await expect(titleLink).toHaveCount(1)
    await titleLink.click({ modifiers: ['ControlOrMeta'] })
    await expect.poll(opened).toEqual(['https://example.com/a', 'https://example.com/k'])

    // A plain press opens nothing, and neither opens a tab.
    await titleLink.click()
    await page.waitForTimeout(300)
    expect(await opened()).toHaveLength(2)
    await expect(tabs).toHaveCount(tabCount)
  } finally {
    await ws.close()
  }
})

test('Cmd+click on a page that is one web address opens it from the title', async () => {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  try {
    const opened = await fakeBrowser(ws)
    await gotoSection(page, 'Notebook')
    await hoist(page, BARE, 'https://example.com/bare')
    const titleLink = page.locator(`${main} .hoist-title .auto-link, ${main} .hoist-title .web-link`)
    await expect(titleLink).toHaveCount(1)
    await titleLink.click({ modifiers: ['ControlOrMeta'] })
    await expect.poll(opened).toEqual(['https://example.com/bare'])
    await titleLink.click()
    await page.waitForTimeout(300)
    expect(await opened()).toHaveLength(1)
  } finally {
    await ws.close()
  }
})

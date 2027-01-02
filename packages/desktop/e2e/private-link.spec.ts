// A node opened to anyone with its link from the Share window (docs/plans/network-2-links.md, 2b, step 5), on an
// instance that runs the relay too: the copied link opens the node in a browser, with what Aleph itself made for it,
// a reset ends the link that was sent, and No one closes the one after it. Every name and text is invented.
//
//   env -u ELECTRON_RUN_AS_NODE E2E_APP=<a release build> \
//     npx playwright test e2e/private-link.spec.ts

import { chromium, expect, test, type Browser } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { buttonOf, dialogOf, firstShare, withStand } from './network-support.js'
import { ANA_TREE, TRIP, copied, makeIdentity, setTheme, showTrip, tripRow } from './shared-node-support.js'

const WITHIN = 20_000
let browser: Browser
test.beforeAll(async () => {
  browser = await chromium.launch()
})
test.afterAll(() => browser.close())

/** `link` in a browser that has opened nothing before. */
async function visit(link: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } })
  const page = await context.newPage()
  await page.goto(link)
  await expect(page.locator('html.is-unlocking')).toHaveCount(0)
  return page
}

const everyone = (page: Page): Locator => dialogOf(page).getByRole('combobox', { name: 'Everyone else', exact: true })
async function shot(page: Page, name: string): Promise<void> {
  if (process.env['SHOTS'] === undefined) return
  for (const theme of ['dark', 'light']) {
    await setTheme(page, theme)
    await page.screenshot({ path: `${process.env['SHOTS']}/link-${name}-${theme}.png` })
  }
}
/** Share… on the node again. */
async function share(page: Page): Promise<void> {
  await tripRow(page).locator('.block-editor-input').first().click({ button: 'right' })
  await page.locator('.block-context-menu').getByText('Share…', { exact: true }).click()
  await expect(everyone(page)).toBeVisible()
}
/** The link the window copies, once it says so. */
async function copyLink(page: Page, toast: string): Promise<string> {
  await buttonOf(page, 'Copy link').click()
  await expect(page.getByText(toast)).toBeVisible({ timeout: WITHIN })
  return copied(page)
}

test('the copied link opens the node in a browser, a reset ends it, and No one closes the next', async () => {
  await withStand(async ({ open, relay }) => {
    const { page } = await open(ANA_TREE)
    await makeIdentity(page)
    await showTrip(page)
    await firstShare(page, tripRow(page), 'Trip plan', 'Ana Lima', 'ana')

    // Copy link makes the choice hold, so the link opens the node from the moment it is copied.
    await everyone(page).selectOption('link-edit')
    await expect(dialogOf(page)).toContainText('Press Share and anyone with the link can read this node')
    await shot(page, 'opening')
    const first = await copyLink(page, 'Link copied. Anyone with it can edit.')
    expect(first.startsWith(`http://${relay.domain}/@ana/${TRIP}#`)).toBe(true)
    await expect(buttonOf(page, 'Done')).toBeEnabled()
    await shot(page, 'open')
    const live = await visit(first)
    await expect(live.locator('h1')).toHaveText('Trip plan', { timeout: WITHIN })
    await expect(live.locator('article')).toContainText('Book the ferry')
    await expect(live.locator('footer')).toContainText('from Ana Lima’s Aleph. To edit it, open it in Aleph.')

    // A reset: the link that was sent opens nothing, and the next one does.
    await buttonOf(page, 'Reset link').click()
    await expect(dialogOf(page)).toContainText('the link you’ve sent stops working')
    await shot(page, 'reset')
    await buttonOf(page, 'Done').click()
    await expect(dialogOf(page)).toHaveCount(0, { timeout: WITHIN })
    await share(page)
    const second = await copyLink(page, 'Link copied. Anyone with it can edit.')
    expect(second).not.toBe(first)
    await expect((await visit(second)).locator('h1')).toHaveText('Trip plan')
    const ended = await visit(first)
    await expect(ended.locator('body')).not.toContainText('Trip plan')
    await expect(ended.locator('body')).not.toContainText('Book the ferry')

    // Can view: the same link, and the version the node was released as.
    await everyone(page).selectOption('link-view')
    await buttonOf(page, 'Done').click()
    await expect(dialogOf(page)).toHaveCount(0, { timeout: WITHIN })
    const read = await visit(second)
    await expect(read.locator('h1')).toHaveText('Trip plan')
    await expect(read.locator('article')).toContainText('Book the ferry')
    await expect(read.locator('footer')).not.toContainText('To edit it')

    await share(page)
    await expect(everyone(page)).toHaveValue('link-view')
    await everyone(page).selectOption('people')
    await shot(page, 'closing')
    await buttonOf(page, 'Done').click()
    await expect(page.getByText('The link no longer opens “Trip plan”')).toBeVisible({ timeout: WITHIN })
    await expect((await visit(second)).locator('body')).not.toContainText('Trip plan')
  })
})

// Web embeds (MD3, docs/plans/media-figures.md): a row whose whole text is
// one web link asks "Show previews from …?" once per site, fetches nothing
// before a yes, then shows the page's card; the answer is kept and listed in
// Settings › Previews. A local server stands in for the web.

import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-10-09 Fri 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`

// A 1×1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

let server: Server
let requests: string[] = []
let origin = ''

test.beforeAll(async () => {
  server = createServer((req, res) => {
    requests.push(req.url ?? '')
    if (req.url === '/cover.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' })
      res.end(PNG)
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(`<!doctype html><html><head><title>Fallback</title>
<meta property="og:title" content="A Field Guide to Moss">
<meta property="og:description" content="Forty kinds, and where they grow.">
<meta property="og:site_name" content="Moss Society">
<meta property="og:image" content="/cover.png">
</head><body>moss</body></html>`)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(() => {
  server.close()
})

test('a link alone on a row asks once per site, fetches nothing before a yes, then shows its card', async () => {
  requests = []
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer('md300000-0000-4000-a000-000000000001')}*** Read ${origin}/moss later
${drawer('md300000-0000-4000-a000-000000000002')}*** [[${origin}/moss][the moss guide]]
${drawer('md300000-0000-4000-a000-000000000003')}`
  const ws = await launchWith(source)
  try {
    const { page } = ws
    await gotoSection(page, 'Home')
    const ask = page.locator('.web-embed-ask')
    // Only the rows that are a link alone ask: an address, or one in Org's
    // form, as a pasted address is written.
    await expect(ask).toHaveCount(2)
    await expect(ask.first()).toContainText('Show previews from 127.0.0.1?')
    await page.waitForTimeout(500)
    expect(requests).toEqual([])

    await ask.first().getByRole('button', { name: 'Show', exact: true }).click()
    const card = page.locator('.web-embed-card').first()
    await expect(page.locator('.web-embed-card')).toHaveCount(2)
    await expect(card.locator('.web-embed-card-title')).toHaveText('A Field Guide to Moss')
    await expect(card.locator('.web-embed-card-description')).toHaveText('Forty kinds, and where they grow.')
    await expect(card.locator('.web-embed-card-site')).toHaveText('Moss Society')
    await expect(card.locator('img.web-embed-card-image')).toHaveAttribute('src', /^data:image\/png;base64,/)
    expect(requests).toContain('/moss')

    // Kept, and listed in Settings › Previews.
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .app-menu-item', { hasText: 'Previews' }).click()
    await expect(page.locator('.settings-pane .settings-item-label')).toHaveText(['127.0.0.1'])
    await page.getByRole('switch', { name: 'Show previews from 127.0.0.1' }).click()
    await page.keyboard.press('Escape')
    await expect(page.locator('.web-embed')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test("an answer given in quick capture shows in the main window at once", async () => {
  // Each window read the answers once, as it loaded: one given in quick
  // capture was asked again in the outline (2026-10-11).
  requests = []
  const source = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** ${origin}/moss
${drawer('md300000-0000-4000-a000-000000000001')}`
  const ws = await launchWith(source)
  try {
    const { page, app } = ws
    await gotoSection(page, 'Home')
    await expect(page.locator('.web-embed-ask')).toHaveCount(1)

    const opened = app.waitForEvent('window')
    await page.keyboard.press('Meta+k')
    await page.keyboard.type('quick capture')
    await expect(page.locator('.global-search-item--selected')).toContainText('Quick capture')
    await page.keyboard.press('Enter')
    const capture = await opened
    await capture.locator('.capture-window .block-editor-input').click()
    await capture.keyboard.type(`${origin}/moss`)
    const ask = capture.locator('.web-embed-ask')
    await expect(ask).toContainText('Show previews from 127.0.0.1?')
    await ask.getByRole('button', { name: 'Show', exact: true }).click()

    await expect(page.locator('.web-embed-ask')).toHaveCount(0)
    await expect(page.locator('.web-embed-card .web-embed-card-title')).toHaveText('A Field Guide to Moss')
  } finally {
    await ws.close()
  }
})

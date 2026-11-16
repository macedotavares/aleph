// Where a node was made (docs/plans/where-made.md): Settings › Places turned
// on, the window reads where the Mac is (emulated here), a row made after
// is stamped with the place the lookup names (a stand-in for OpenStreetMap),
// the places made once, chained up to the country; its page says "Made in
// Alvalade, Lisboa, Portugal". Off, nothing is read or recorded.

import { createServer, type Server } from 'node:http'
import { expect, test } from '@playwright/test'
import { gotoSection, launchWith, workspaceText } from './workspace.js'

const STAMP = '[2026-11-16 Mon 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A first row
${drawer('wm000000-0000-4000-a000-000000000001')}`

let server: Server
let base = ''
let asked = 0

test.beforeAll(async () => {
  server = createServer((req, res) => {
    asked += 1
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ address: { road: 'Avenida de Roma', neighbourhood: 'Alvalade', city: 'Lisboa', country: 'Portugal' } }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
})

test.afterAll(() => server.close())

test('a row made with Places on links to where it was made, shown on its page', async () => {
  const ws = await launchWith(SOURCE, { env: { ALEPH_PLACES_URL: base } })
  const { page } = ws
  try {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setGeolocationOverride', { latitude: 38.7486, longitude: -9.1452, accuracy: 15 })
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    await expect(page.locator('.settings-pane-title')).toHaveText('Places')
    await page.getByLabel('Record where notes are made').click()
    await page.keyboard.press('Escape')

    await gotoSection(page, 'Home')
    // The window's reading reaches the main process before the row is made.
    await page.waitForTimeout(800)
    await page.locator('.block-editor-input', { hasText: 'A first row' }).click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Written in Alvalade')
    await page.keyboard.press('Escape')

    await expect.poll(() => workspaceText(ws.dir)).toMatch(/Written in Alvalade\n:PROPERTIES:\n(?:.*\n)*?:MADE_AT: \[\[id:[^\]]+\]\]/)
    expect(asked).toBe(1)
    const text = workspaceText(ws.dir)
    for (const place of ['Alvalade', 'Lisboa', 'Portugal']) expect(text).toContain(`* ${place}  :place:`)

    // Its page says where.
    await page.locator('.outline-item-row', { has: page.locator('.block-editor-input', { hasText: 'Written in Alvalade' }) }).locator('.outline-item-bullet').first().dblclick()
    await expect(page.locator('.hoist-title')).toHaveText('Written in Alvalade')
    await expect(page.locator('.page-made-in')).toHaveText('Made in Alvalade, Lisboa, Portugal')
  } finally {
    await ws.close()
  }
})

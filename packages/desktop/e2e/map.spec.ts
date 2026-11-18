// The Map section, part 1: the ground (docs/plans/map-section.md). The map
// opens from the sidebar and Cmd+7, draws the world built into the app, and
// asks once whether to draw detail from the web; until a yes nothing reaches
// the web, held by a stand-in for OpenFreeMap that records every request.
// The credit unfolds and folds, its words centred on its glass, read from
// the pixels in both themes.

import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'
import { colourDistance, mainColour, textInk, type Rgb } from './ink.js'
import { gotoSection, launchWith, ONE_PROPERTY_ONE_TAG } from './workspace.js'

/** A stand-in for OpenFreeMap: the tiles' index, and an empty answer for every piece. */
async function standIn(): Promise<{ url: string; asked: IncomingMessage[]; close: () => Promise<void> }> {
  const asked: IncomingMessage[] = []
  let base = ''
  const server: Server = createServer((req, res) => {
    asked.push(req)
    if (req.url === '/planet') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ tiles: [`${base}/planet/test/{z}/{x}/{y}.pbf`] }))
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { url: base, asked, close: () => new Promise((resolve) => server.close(() => resolve())) }
}

/** Waits until the map has drawn every piece it asked for. */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const map = (document.querySelector('.map-canvas') as (HTMLElement & { __map?: { loaded(): boolean; areTilesLoaded(): boolean } }) | null)?.__map
    return map !== undefined && map.loaded() && map.areTilesLoaded()
  }, undefined, { timeout: 20_000 })
  await page.waitForTimeout(300)
}

async function jumpTo(page: Page, lng: number, lat: number, zoom: number): Promise<void> {
  await page.evaluate(([lng, lat, zoom]) => {
    const map = (document.querySelector('.map-canvas') as HTMLElement & { __map: { jumpTo(o: object): void } }).__map
    map.jumpTo({ center: [lng, lat], zoom })
  }, [lng, lat, zoom] as const)
  await settled(page)
}

const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const
const WATER = { light: hex('#d2e2f1'), dark: hex('#141d29') }

test('the Map draws the built-in world, asks once, and reaches the web only after a yes', async () => {
  const web = await standIn()
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_MAP_URL: web.url } })
  try {
    const { page } = ws
    await gotoSection(page, 'Map')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label')).toHaveText('Map')
    await expect(page.locator('.map-view')).toBeVisible()
    await settled(page)

    // The world, from the app alone: the open Atlantic off Portugal is water.
    await jumpTo(page, -20, 38, 4)
    const box = (await page.locator('.map-view').boundingBox())!
    const sea = await mainColour(page, { x: box.x + box.width * 0.55, y: box.y + box.height / 2 - 20, width: 40, height: 40 })
    expect(colourDistance(sea, WATER.light)).toBeLessThan(0.03)

    // The question, and nothing sent while it waits.
    const ask = page.locator('.map-ask')
    await expect(ask).toBeVisible()
    await expect(ask).toContainText('Draw streets and detail from the web?')
    expect(web.asked).toHaveLength(0)

    // No: the card goes, and past the built-in world's zooms the map draws it larger, still asking nothing.
    await ask.getByRole('button', { name: 'Keep it offline' }).click()
    await expect(ask).toHaveCount(0)
    await jumpTo(page, -8.61, 41.15, 9)
    expect(web.asked).toHaveLength(0)

    // The answer is kept: Settings › Places shows it, and a yes there reaches the web at once.
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    const detailSwitch = page.getByRole('switch', { name: 'Draw streets and detail from the web' })
    await expect(detailSwitch).toHaveAttribute('aria-checked', 'false')
    await detailSwitch.click()
    await expect(detailSwitch).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
    await settled(page)
    await expect.poll(() => web.asked.some((r) => /\/planet\/test\/9\/\d+\/\d+\.pbf$/.test(r.url ?? ''))).toBe(true)
    // Each request names the app, and nothing else of the person's.
    for (const req of web.asked) expect(req.headers['user-agent']).toMatch(/^Aleph\/\d/)

    // And off again: nothing more goes.
    await page.keyboard.press('Meta+,')
    await page.locator('.settings-pane-nav .sidebar-item', { hasText: 'Places' }).click()
    await page.getByRole('switch', { name: 'Draw streets and detail from the web' }).click()
    await page.keyboard.press('Escape')
    const sent = web.asked.length
    await jumpTo(page, 2.35, 48.85, 10)
    expect(web.asked.length).toBe(sent)
  } finally {
    await ws.close()
    await web.close()
  }
})

test('Cmd+7 opens the Map, and the sections keep their keys', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_MAP_URL: 'http://127.0.0.1:9' } })
  try {
    const { page } = ws
    const active = page.locator('.sidebar-item--active .sidebar-item-label')
    await page.keyboard.press('Meta+7')
    await expect(active).toHaveText('Map')
    await page.keyboard.press('Meta+3')
    await expect(active).toHaveText('Graph')
    await page.keyboard.press('Meta+4')
    await expect(page.locator('.sidebar-item--active .sidebar-item-label, .sidebar-folded .sidebar-item--active .sidebar-item-label').first()).toHaveText('Library')
  } finally {
    await ws.close()
  }
})

test('the credit unfolds and folds, its words centred on its glass, in both themes', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_MAP_URL: 'http://127.0.0.1:9' } })
  try {
    const { page } = ws
    await gotoSection(page, 'Map')
    await settled(page)
    await page.locator('.map-ask').getByRole('button', { name: 'Keep it offline' }).click()
    const credit = page.locator('.map-credit')
    for (const scheme of ['light', 'dark'] as const) {
      await page.evaluate((s) => document.documentElement.setAttribute('data-theme', s), scheme)
      await jumpTo(page, -20, 38, 4)
      // The map takes the theme's colours.
      const box = (await page.locator('.map-view').boundingBox())!
      const sea = await mainColour(page, { x: box.x + box.width * 0.55, y: box.y + box.height / 2 - 20, width: 40, height: 40 })
      expect(colourDistance(sea, WATER[scheme])).toBeLessThan(0.03)

      // A capital's ink, centred on the glass it sits on.
      const pill = (await credit.boundingBox())!
      const letter = await textInk(page, credit, 'O')
      const middle = pill.y + pill.height / 2
      expect(Math.abs((letter.top + letter.bottom) / 2 - middle), `${scheme}: the credit's words off its middle`).toBeLessThanOrEqual(0.75)
    }

    // A click unfolds the sources; a click on the map folds them.
    await credit.getByRole('button').click()
    await expect(credit.getByRole('link')).toHaveText(['OpenFreeMap', '© OpenMapTiles', '© OpenStreetMap'])
    const box = (await page.locator('.map-view').boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(credit.getByRole('link')).toHaveCount(0)
    await expect(credit).toHaveText('© OpenStreetMap')
  } finally {
    await ws.close()
  }
})

test('hidden a while, the map lets go of what it holds, and comes back where it was left', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG, { env: { ALEPH_MAP_URL: 'http://127.0.0.1:9' } })
  try {
    const { page } = ws
    await gotoSection(page, 'Map')
    await settled(page)
    await page.locator('.map-ask').getByRole('button', { name: 'Keep it offline' }).click()
    await jumpTo(page, -9.14, 38.72, 6)
    const held = () => page.evaluate(() => (document.querySelector('.map-canvas') as HTMLElement & { __map?: unknown }).__map !== undefined)

    // A short look elsewhere finds it whole.
    await gotoSection(page, 'Home')
    await page.waitForTimeout(1_000)
    expect(await held()).toBe(true)
    await gotoSection(page, 'Map')

    // Past the release, it's gone while hidden, and made again on return, where it was.
    await gotoSection(page, 'Home')
    await expect.poll(held, { timeout: 25_000, intervals: [1_000] }).toBe(false)
    await gotoSection(page, 'Map')
    await settled(page)
    const centre = await page.evaluate(() => {
      const map = (document.querySelector('.map-canvas') as HTMLElement & { __map: { getCenter(): { lng: number; lat: number }; getZoom(): number } }).__map
      return { ...map.getCenter(), zoom: map.getZoom() }
    })
    expect(centre.lng).toBeCloseTo(-9.14, 1)
    expect(centre.lat).toBeCloseTo(38.72, 1)
    expect(centre.zoom).toBeCloseTo(6, 1)
  } finally {
    await ws.close()
  }
})

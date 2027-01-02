// A card's picture (docs/plans/page-icons-and-covers.md, part 4; backlog
// #1649): under Cards, each card shows a picture across its top, above its
// bullet and text, 16:9 to its width, cropped at its centre: its node's cover
// by default. View… › Picture, under Cards alone, takes it instead from a
// field holding an image on one of the rows, or None; Fit beside it shows
// each picture whole. Kept in the file as `:CARD_PICTURE:`, each change one
// undo step; a card with no picture shows no band, its text at its top.

import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, type Workspace, workspaceText } from './workspace.js'
import { drawer } from '../test-support/org-headings.js'
import { rowOf } from './rows.js'
import { choicesOf, choose } from './dropdowns.js'

const TEAM = 'cf000000-0000-4000-a000-000000000001'
const ANA = 'cf000000-0000-4000-a000-000000000002'
const BO = 'cf000000-0000-4000-a000-000000000003'
const CY = 'cf000000-0000-4000-a000-000000000004'
const PHOTO = 'cf000000-0000-4000-a000-000000000005'
const NOTES = 'cf000000-0000-4000-a000-000000000006'

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Team
${drawer(TEAM, ':LAYOUT: cards\n')}**** Ana
${drawer(ANA, ':COVER: [[file:assets/ana-cover.png]]\n:photo: [[file:assets/ana.png][ana.png]]\n:notes: likes maps\n')}**** Bo
${drawer(BO, ':photo: [[file:assets/bo.png][bo.png]]\n')}**** Cy
${drawer(CY)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** photo
${drawer(PHOTO, ':TYPE: free\n:MULTI: true\n')}*** notes
${drawer(NOTES, ':TYPE: free\n:MULTI: false\n')}`

const main = (page: Page): Locator => page.locator('.app-main:not(.app-main--side)')
const card = (page: Page, id: string): Locator => main(page).locator(`.outline-item.card-row:has(> .outline-item-row[data-row-block-id="${id}"])`)
const band = (page: Page, id: string): Locator => card(page, id).locator(':scope > .card-picture')
const panel = (page: Page): Locator => page.locator('.view-panel-body').first()
const pictureSelect = (page: Page): Locator => panel(page).getByLabel('Picture', { exact: true })

const drawerOf = (ws: Workspace, blockId: string): string => {
  const text = workspaceText(ws.dir)
  const at = text.indexOf(`:ID: ${blockId}`)
  return at === -1 ? '' : text.slice(at, text.indexOf(':END:', at))
}

/** A picture's bytes, base64: `width` by `height`, a gradient from `from` to `to`, drawn in the page; with `grain`, noise over it, so it is big on disk. */
const gradient = (page: Page, width: number, height: number, from: string, to: string, grain = false): Promise<string> =>
  page.evaluate(
    ({ w, h, a, b, noise }) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const g = canvas.getContext('2d')
      if (g === null) throw new Error('no 2d context')
      const fill = g.createLinearGradient(0, 0, w, h)
      fill.addColorStop(0, a)
      fill.addColorStop(1, b)
      g.fillStyle = fill
      g.fillRect(0, 0, w, h)
      if (noise) {
        const image = g.getImageData(0, 0, w, h)
        for (let i = 0; i < image.data.length; i += 4) image.data[i] = Math.floor(Math.random() * 256)
        g.putImageData(image, 0, 0)
      }
      return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length)
    },
    { w: width, h: height, a: from, b: to, noise: grain },
  )

/** The pictures the rows name, written into the folder's `assets/`: the cover wide and big on disk, the photos tall and small. */
async function writePictures(page: Page, ws: Workspace): Promise<void> {
  const assets = join(ws.dir, 'assets')
  mkdirSync(assets, { recursive: true })
  const pictures: Array<[string, number, number, string, string, boolean]> = [
    ['ana-cover.png', 2400, 1600, '#2f6f4f', '#d9c27a', true],
    ['ana.png', 300, 480, '#7a2f4f', '#f0d0a0', false],
    ['bo.png', 300, 480, '#2f4f7a', '#a0d0f0', false],
  ]
  for (const [name, w, h, a, b, grain] of pictures) writeFileSync(join(assets, name), Buffer.from(await gradient(page, w, h, a, b, grain), 'base64'))
}

/** The copies drawn small, in the app's cache (`userdata`, beside the test's folder). */
const copies = (ws: Workspace): string[] => {
  const dir = join(ws.dir, 'userdata', 'card-pictures')
  return existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.webp')) : []
}

/** What a band's picture was served from (its copy's host, or the picture itself), its size, and whether it was drawn this run. */
const servedOf = (locator: Locator) =>
  locator.locator('img').evaluate((img: HTMLImageElement) => ({
    host: new URL(img.src).host,
    drawn: new URL(img.src).search === '?drawn',
    width: img.naturalWidth,
    height: img.naturalHeight,
  }))

async function openTeam(page: Page): Promise<void> {
  await gotoSection(page, 'Notebook')
  await rowOf(page, TEAM).locator('.outline-item-bullet').first().dblclick()
  await expect(main(page).locator('.hoist-title')).toHaveText(['Team'])
  await expect(main(page).locator('.outline-item.card-row')).toHaveCount(3)
}

/** A band's picture: its file, how it fills the band, its opacity, and whether it decoded. */
const pictureOf = (locator: Locator) =>
  locator.locator('img').evaluate((img: HTMLImageElement) => ({
    file: decodeURIComponent(new URL(img.src).pathname.split('/').pop() ?? ''),
    fit: getComputedStyle(img).objectFit,
    opacity: getComputedStyle(img).opacity,
    decoded: img.complete && img.naturalWidth > 0,
  }))

async function openView(page: Page): Promise<void> {
  if (!(await panel(page).isVisible())) await page.locator('.page-view-button').click()
  await expect(panel(page)).toBeVisible()
}

test("a card shows its node's cover by default, and View… › Picture takes a field's, fitted, or none, each one undo step", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await writePictures(page, ws)
    await openTeam(page)

    // Ana's cover across her card's top, flush with its border, 16:9 to its width, cropped; decoded, then shown.
    await expect(band(page, ANA)).toHaveCount(1)
    await expect.poll(() => pictureOf(band(page, ANA))).toEqual({ file: 'ana-cover.png', fit: 'cover', opacity: '1', decoded: true })
    // A big picture shows as its copy, drawn small and kept in the app's cache, never in the folder.
    expect(await servedOf(band(page, ANA))).toEqual({ host: 'thumb', drawn: true, width: 960, height: 640 })
    expect(copies(ws)).toHaveLength(1)
    expect(readdirSync(join(ws.dir, 'assets')).sort()).toEqual(['ana-cover.png', 'ana.png', 'bo.png'])
    const cardBox = present(await card(page, ANA).boundingBox())
    const bandBox = present(await band(page, ANA).boundingBox())
    expect(Math.abs(bandBox.y - (cardBox.y + 1))).toBeLessThanOrEqual(0.5)
    expect(Math.abs(bandBox.width - (cardBox.width - 2))).toBeLessThanOrEqual(0.5)
    expect(Math.abs(bandBox.height - (bandBox.width * 9) / 16)).toBeLessThanOrEqual(1)
    // Its bullet and text under the band.
    const bullet = present(await card(page, ANA).locator('.outline-item-bullet').first().boundingBox())
    expect(bullet.y).toBeGreaterThan(bandBox.y + bandBox.height)
    // Bo and Cy have no cover: no band, their text at their card's top.
    await expect(band(page, BO)).toHaveCount(0)
    await expect(band(page, CY)).toHaveCount(0)
    const boCard = present(await card(page, BO).boundingBox())
    const boBullet = present(await card(page, BO).locator('.outline-item-bullet').first().boundingBox())
    expect(boBullet.y - boCard.y).toBeLessThan(24)

    // View… › Picture, under Cards: the cover, the fields holding an image on a row, none.
    await openView(page)
    await expect(pictureSelect(page)).toHaveText('Cover')
    expect(await choicesOf(pictureSelect(page))).toEqual(['Cover', 'photo', 'None'])
    await expect(panel(page).getByRole('switch', { name: 'Fit' })).toHaveAttribute('aria-checked', 'false')

    // From the photo field: each card's first image in it, Cy none.
    await choose(pictureSelect(page), 'photo')
    await expect.poll(() => drawerOf(ws, TEAM)).toContain(':LAYOUT: cards\n:CARD_PICTURE: field photo\n')
    await expect.poll(() => pictureOf(band(page, ANA))).toEqual({ file: 'ana.png', fit: 'cover', opacity: '1', decoded: true })
    await expect.poll(() => pictureOf(band(page, BO))).toEqual({ file: 'bo.png', fit: 'cover', opacity: '1', decoded: true })
    await expect(band(page, CY)).toHaveCount(0)
    // A small picture shows as it is, with no copy drawn.
    expect(await servedOf(band(page, BO))).toEqual({ host: 'thumb', drawn: false, width: 300, height: 480 })
    expect(copies(ws)).toHaveLength(1)

    // Fit shows each picture whole.
    await panel(page).getByRole('switch', { name: 'Fit' }).click()
    await expect.poll(() => drawerOf(ws, TEAM)).toContain(':CARD_PICTURE: field photo fit\n')
    await expect.poll(async () => (await pictureOf(band(page, BO))).fit).toBe('contain')

    // None takes every band away, and Fit with it.
    await choose(pictureSelect(page), 'None')
    await expect.poll(() => drawerOf(ws, TEAM)).toContain(':CARD_PICTURE: none\n')
    await expect(main(page).locator('.card-picture')).toHaveCount(0)
    await expect(panel(page).getByRole('switch', { name: 'Fit' })).toHaveCount(0)

    // Undo: one step each, back to the photos fitted, then cropped.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawerOf(ws, TEAM)).toContain(':CARD_PICTURE: field photo fit\n')
    await expect.poll(async () => (await pictureOf(band(page, ANA))).file).toBe('ana.png')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => drawerOf(ws, TEAM)).toContain(':CARD_PICTURE: field photo\n')

    // Under the outline, no bands and no Picture; the file keeps the choice for a return to Cards.
    await panel(page)
      .getByRole('radio', { name: 'Outline' })
      .or(panel(page).locator('button', { hasText: 'Outline' }))
      .first()
      .click()
    await page.waitForFunction(() => !document.documentElement.classList.contains('view-fading'))
    await expect.poll(() => drawerOf(ws, TEAM)).not.toContain(':LAYOUT:')
    await expect(main(page).locator('.card-picture')).toHaveCount(0)
    await expect(pictureSelect(page)).toHaveCount(0)
    expect(drawerOf(ws, TEAM)).toContain(':CARD_PICTURE: field photo\n')
  } finally {
    await ws.close()
  }
})

test("a card's picture in both themes: a screenshot of the cards", async () => {
  const ws = await launchWith(SOURCE)
  try {
    const { page } = ws
    await writePictures(page, ws)
    await openTeam(page)
    await expect.poll(() => pictureOf(band(page, ANA))).toEqual({ file: 'ana-cover.png', fit: 'cover', opacity: '1', decoded: true })
    for (const t of ['light', 'dark'] as const) {
      await page.evaluate((v) => {
        document.documentElement.setAttribute('data-theme', v)
      }, t)
      await page.waitForTimeout(200)
      await main(page)
        .locator('.card-grid')
        .first()
        .screenshot({ path: test.info().outputPath(`card-pictures-${t}.png`) })
    }
  } finally {
    await ws.close()
  }
})

test("a big picture's copy is drawn once: the next launch shows it from the app's cache", async () => {
  const ws = await launchWith(SOURCE)
  try {
    await writePictures(ws.page, ws)
    await openTeam(ws.page)
    await expect.poll(() => pictureOf(band(ws.page, ANA))).toEqual({ file: 'ana-cover.png', fit: 'cover', opacity: '1', decoded: true })
    expect(await servedOf(band(ws.page, ANA))).toEqual({ host: 'thumb', drawn: true, width: 960, height: 640 })
    const kept = copies(ws)
    expect(kept).toHaveLength(1)

    const page = await ws.relaunch()
    await openTeam(page)
    await expect.poll(() => pictureOf(band(page, ANA))).toEqual({ file: 'ana-cover.png', fit: 'cover', opacity: '1', decoded: true })
    expect(await servedOf(band(page, ANA))).toEqual({ host: 'thumb', drawn: false, width: 960, height: 640 })
    expect(copies(ws)).toEqual(kept)
  } finally {
    await ws.close()
  }
})

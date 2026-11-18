// A row resting as a pill, its own text (design-system D133, your Inbox and
// answer of 2026-11-18). Selected, its cell draws one box the row's full
// width around its text and its tags, in its node's colour, where a fill
// behind each line used to be, ragged on a wrapped row and short of its
// tags. With the caret beside it, no ring: its text breathes from its ink to
// that colour and back. A press in the blank after its tags puts the caret
// there, the pill selected or not. Read from the pixels, in both themes.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { colourDistance, mainColour, type Rgb } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'

const STAMP = '[2026-11-18 Wed 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const LONG = 'pb000000-0000-4000-a000-000000000001'
const SHORT = 'pb000000-0000-4000-a000-000000000002'
const TEXT =
  'A very long row about the trip to the north in May: the train from Lisbon, two nights in Porto, a day on the Douro, ' +
  'and back through Coimbra to see the old university and its library, with a stop in Aveiro for the canals and the beach.'

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A plain row above
${drawer('pb000000-0000-4000-a000-000000000010')}*** [[id:${LONG}][${TEXT}]]
${drawer('pb000000-0000-4000-a000-000000000011')}*** [[id:${SHORT}][Rio de Janeiro]]
${drawer('pb000000-0000-4000-a000-000000000012')}*** A plain row below
${drawer('pb000000-0000-4000-a000-000000000013')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** ${TEXT}  :viagem:
${drawer(LONG)}*** Rio de Janeiro
${drawer(SHORT)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** viagem
${drawer('pb000000-0000-4000-a000-0000000000a1', ':COLOR: red\n')}`

const widget = (page: Page, id: string) => page.locator(`.outline-item-row[data-row-block-id="${id}"] .pill-widget`).first()
const cellOf = (w: Locator) => w.locator('xpath=ancestor::*[contains(@class, "block-title-cell")][1]')

/** A colour as the page paints it: a swatch of `expr`, read from its pixels. */
async function painted(page: Page, expr: string): Promise<Rgb> {
  await page.evaluate((expr) => {
    const swatch = document.createElement('div')
    swatch.id = 'pill-row-swatch'
    swatch.style.cssText = `position:fixed;left:0;top:0;width:24px;height:24px;z-index:99999;background:${expr}`
    document.body.appendChild(swatch)
  }, expr)
  const colour = await mainColour(page, { x: 2, y: 2, width: 20, height: 20 })
  await page.evaluate(() => document.getElementById('pill-row-swatch')?.remove())
  return colour
}

/** The pixels of `clip` that draw `colour` (within 0.08 in OKLab), as CSS px, and the colour its glyphs draw most. */
async function pixelsOf(page: Page, clip: { x: number; y: number; width: number; height: number }, colour: Rgb, ground: Rgb) {
  const at = { x: Math.floor(clip.x), y: Math.floor(clip.y), width: Math.ceil(clip.width), height: Math.ceil(clip.height) }
  const png = await page.screenshot({ clip: at, scale: 'device', caret: 'hide', animations: 'allow' })
  const raw = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    g.drawImage(bitmap, 0, 0)
    return { w: bitmap.width, h: bitmap.height, d: [...g.getImageData(0, 0, bitmap.width, bitmap.height).data] }
  }, png.toString('base64'))
  const scale = raw.w / at.width
  const hits: { x: number; y: number }[] = []
  const counts = new Map<string, number>()
  for (let y = 0; y < raw.h; y++) {
    for (let x = 0; x < raw.w; x++) {
      const i = (y * raw.w + x) * 4
      const px: Rgb = [raw.d[i]!, raw.d[i + 1]!, raw.d[i + 2]!]
      if (colourDistance(px, colour) < 0.08) hits.push({ x: at.x + x / scale, y: at.y + y / scale })
      // A glyph's core: well clear of the ground.
      if (colourDistance(px, ground) > 0.25) counts.set(px.join(), (counts.get(px.join()) ?? 0) + 1)
    }
  }
  const ink = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0].split(',').map(Number) as Rgb | undefined
  return { hits, ink }
}

/** Where a ring in `colour` stands around `box`: each side's pixels in a strip across that edge, or null. */
async function ringAround(page: Page, box: { x: number; y: number; width: number; height: number }, colour: Rgb, ground: Rgb) {
  const midX = box.x + box.width / 2
  const midY = box.y + box.height / 2
  const side = async (clip: { x: number; y: number; width: number; height: number }, pick: (p: { x: number; y: number }) => number, far: 'min' | 'max') => {
    const { hits } = await pixelsOf(page, clip, colour, ground)
    if (hits.length === 0) return null
    const values = hits.map(pick)
    return far === 'min' ? Math.min(...values) : Math.max(...values)
  }
  return {
    left: await side({ x: box.x - 10, y: midY - 4, width: 12, height: 8 }, (p) => p.x, 'min'),
    right: await side({ x: box.x + box.width - 2, y: midY - 4, width: 12, height: 8 }, (p) => p.x, 'max'),
    top: await side({ x: midX - 10, y: box.y - 10, width: 20, height: 12 }, (p) => p.y, 'min'),
    bottom: await side({ x: midX - 10, y: box.y + box.height - 2, width: 20, height: 12 }, (p) => p.y, 'max'),
  }
}

/** The pill's text colour at the peak of its breath: its animation paused at the end of a way. */
async function atPeak(w: Locator, peak: boolean) {
  await expect
    .poll(() => w.locator('.clone-pill').evaluate((el) => el.getAnimations().some((a) => (a as CSSAnimation).animationName === 'row-pill-breathe')))
    .toBe(true)
  await w.locator('.clone-pill').evaluate((el, peak) => {
    const breath = el.getAnimations().find((a) => (a as CSSAnimation).animationName === 'row-pill-breathe')!
    breath.pause()
    breath.currentTime = peak ? Number(breath.effect!.getTiming().duration) - 1 : 0
  }, peak)
}

test('a selected pill row draws one box its full width around its text and its tags, in its colour, with no fill', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const long = widget(page, LONG)
    const short = widget(page, SHORT)
    await expect(long).toBeVisible()
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const ground = await painted(page, 'var(--surface)')
      const red = await painted(page, 'var(--tag-red)')
      const accent = await painted(page, 'var(--accent)')

      // The tagged row, wrapped: one box around every line and its tag.
      await long.locator('.clone-pill').click({ position: { x: 20, y: 8 } })
      await expect(long).toHaveAttribute('data-slot', 'selected')
      const cell = (await cellOf(long).boundingBox())!
      const chip = (await cellOf(long).locator('.block-tag').first().boundingBox())!
      const below = (await page.locator('.outline-item-row', { hasText: 'A plain row below' }).first().locator('.block-title-cell').boundingBox())!
      // The cell holds the text's three lines and the tag after them, and runs the column's width.
      expect(cell.height, theme).toBeGreaterThan(60)
      expect(chip.x + chip.width, theme).toBeLessThanOrEqual(cell.x + cell.width)
      expect(chip.y + chip.height, theme).toBeLessThanOrEqual(cell.y + cell.height)
      expect(Math.abs(cell.x + cell.width - (below.x + below.width)), theme).toBeLessThan(2)
      const ring = await ringAround(page, cell, red, ground)
      expect(ring.left, `${theme}: the ring's left`).not.toBeNull()
      expect(ring.right, `${theme}: the ring's right`).not.toBeNull()
      expect(ring.top, `${theme}: the ring's top`).not.toBeNull()
      expect(ring.bottom, `${theme}: the ring's bottom`).not.toBeNull()
      expect(ring.left!, theme).toBeLessThan(cell.x)
      expect(ring.right!, theme).toBeGreaterThan(cell.x + cell.width)
      expect(ring.top!, theme).toBeLessThan(cell.y)
      expect(ring.bottom!, theme).toBeGreaterThan(cell.y + cell.height)
      // No fill behind the text: the cell's ground is the page's.
      const fill = await mainColour(page, { x: cell.x + 4, y: cell.y + 4, width: cell.width / 2, height: cell.height - 8 })
      expect(colourDistance(fill, ground), `${theme}: no fill`).toBeLessThan(0.02)

      // An untagged node's box is the accent's.
      await short.locator('.clone-pill').click()
      await expect(short).toHaveAttribute('data-slot', 'selected')
      const shortRing = await ringAround(page, (await cellOf(short).boundingBox())!, accent, ground)
      expect(shortRing.right, `${theme}: the untagged ring`).not.toBeNull()
      // The box was the selection's: the long row's went with it.
      expect((await ringAround(page, cell, red, ground)).right, `${theme}: the first box gone`).toBeNull()
    }
  } finally {
    await ws.close()
  }
})

test('with the caret beside a pill row, no ring: its text breathes from its ink to its colour', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const long = widget(page, LONG)
    const short = widget(page, SHORT)
    await expect(long).toBeVisible()
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
      const ground = await painted(page, 'var(--surface)')
      const red = await painted(page, 'var(--tag-red)')
      const accent = await painted(page, 'var(--accent)')
      const ink = await painted(page, 'var(--ink)')
      for (const [w, colour] of [[long, red], [short, accent]] as const) {
        await w.locator('.clone-pill').click({ position: { x: 20, y: 8 } })
        await page.keyboard.press('ArrowRight')
        await expect(w).toHaveAttribute('data-slot', 'caretRight')
        const cell = (await cellOf(w).boundingBox())!
        // No ring around the row.
        expect((await ringAround(page, cell, colour, ground)).right, `${theme}: no ring`).toBeNull()
        // Its first line's glyphs, at either end of the breath.
        const line = { x: cell.x, y: cell.y, width: Math.min(cell.width, 160), height: 22 }
        await atPeak(w, false)
        const rest = (await pixelsOf(page, line, colour, ground)).ink!
        expect(colourDistance(rest, ink), `${theme}: the breath starts at the ink`).toBeLessThan(0.06)
        await atPeak(w, true)
        const peak = (await pixelsOf(page, line, colour, ground)).ink!
        expect(colourDistance(peak, colour), `${theme}: the breath reaches the node's colour`).toBeLessThan(0.06)
      }
    }
  } finally {
    await ws.close()
  }
})

test('a press in the blank after a pill row\'s tags puts the caret there, the pill selected or not', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Home')
    const long = widget(page, LONG)
    await expect(long).toBeVisible()
    const blank = async () => {
      const cell = (await cellOf(long).boundingBox())!
      const chip = (await cellOf(long).locator('.block-tag').first().boundingBox())!
      return { x: cell.x + cell.width - 8, y: chip.y + chip.height / 2 }
    }
    // From elsewhere.
    await page.locator('.outline-item-row', { hasText: 'A plain row below' }).first().locator('.block-editor-input').click()
    let at = await blank()
    await page.mouse.click(at.x, at.y)
    await expect(long).toHaveAttribute('data-slot', 'caretRight')
    // From the pill selected: it had the focus already, and stayed selected.
    await page.keyboard.press('ArrowLeft')
    await expect(long).toHaveAttribute('data-slot', 'selected')
    at = await blank()
    await page.mouse.click(at.x, at.y)
    await expect(long).toHaveAttribute('data-slot', 'caretRight')
  } finally {
    await ws.close()
  }
})

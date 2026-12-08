// A collapsed row's halo is a conic gradient through its tags' colours
// (backlog 01a1fe5d-4, the spec): in the order the tags stand on the
// row, evenly spaced from 12 o'clock, the first colour repeated as the last
// stop so the circle closes with no seam, blended in oklab. One tag keeps a
// solid disc in its colour, no tag the plain halo. Read from the pixels, in
// both themes: the seam at 12 o'clock, the stops where they stand, the disc
// centred on its bullet within 0.75 px (the ink helper, `ink.ts`).

import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { colourDistance, inkIn, pixelsIn, type Pixels, type Rgb } from './ink.js'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'

const STAMP = '[2026-11-22 Sun 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `ba000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`

// Rows with a child each, so they fold and show the halo: no tags, then one
// of each of three tags, then two, three and five of them. The tags' colours
// stand far apart in hue.
const ROWS = [
  { name: 'Zero', tags: [] },
  { name: 'OneA', tags: ['alpha'] },
  { name: 'OneB', tags: ['beta'] },
  { name: 'OneC', tags: ['gamma'] },
  { name: 'Two', tags: ['alpha', 'beta'] },
  { name: 'Three', tags: ['alpha', 'beta', 'gamma'] },
  { name: 'Five', tags: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'] },
] as const
const TAGS = { alpha: 'red', beta: 'green', gamma: 'blue', delta: 'yellow', epsilon: 'magenta' }
const rowId = (name: string) => id(10 + ROWS.findIndex((r) => r.name === name))

const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}${ROWS.map((r, i) =>
  `*** ${r.name}${r.tags.length ? `  :${r.tags.join(':')}:` : ''}\n${drawer(id(10 + i))}**** under ${r.name}\n`).join('')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}${Object.entries(TAGS).map(([tag, color], i) => `*** ${tag}\n${drawer(id(40 + i), `:COLOR: ${color}\n`)}`).join('')}`

const bulletOf = (page: Page, name: string) =>
  page.locator(`.app-main .outline-item-row[data-row-block-id="${rowId(name)}"]`).first().locator('.outline-item-bullet')
const haloOf = (page: Page, name: string) => bulletOf(page, name).locator('.outline-item-bullet-halo')

/** The halo's box and its centre, in page CSS px. */
async function haloBox(page: Page, name: string) {
  const b = present(await haloOf(page, name).boundingBox())
  return { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }
}

/** The ring at `angle` degrees clockwise from 12 o'clock, `radius` CSS px out from the halo's centre. */
const ringAt = (px: Pixels, box: { cx: number; cy: number }, angle: number, radius = 6.5): Rgb => {
  const a = (angle * Math.PI) / 180
  return px.at(box.cx + radius * Math.sin(a), box.cy - radius * Math.cos(a))
}

async function pixelsOfHalo(page: Page, name: string) {
  const box = await haloBox(page, name)
  const px = await pixelsIn(page, { x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6 })
  return { box, px }
}

test('a folded row\'s halo is a seamless oklab gradient through its tags\' colours', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await gotoSection(page, 'Notebook')
    // Rows loaded with children start folded: each draws its halo.
    for (const { name } of ROWS) await expect(bulletOf(page, name)).toHaveAttribute('data-collapsed', '')
    await page.mouse.move(2, 2)

    // The engine takes `in oklab` and draws it apart from sRGB's: the middle
    // of red to lime is a brighter yellow-green in oklab, a dull brown in sRGB.
    expect(await page.evaluate(() => CSS.supports('background-image', 'conic-gradient(in oklab from 0deg, red, lime, red)'))).toBe(true)
    await page.evaluate(() => {
      for (const [i, space] of ['oklab', 'srgb'].entries()) {
        const el = document.createElement('div')
        el.id = `probe-${space}`
        el.style.cssText = `position:fixed;z-index:99999;left:300px;top:${300 + i * 40}px;width:100px;height:20px;background:linear-gradient(in ${space} 90deg, red, lime)`
        document.body.appendChild(el)
      }
    })
    const probed = await pixelsIn(page, { x: 300, y: 300, width: 100, height: 60 })
    await page.evaluate(() => { document.querySelectorAll('[id^="probe-"]').forEach((el) => { el.remove() }) })
    expect(colourDistance(probed.at(350, 310), probed.at(350, 350)), 'oklab and sRGB meet red and lime in different colours').toBeGreaterThan(0.05)

    // The halo's fill, as the page has it: a plain disc for no tag and for
    // one; for several the conic gradient in oklab, one stop a tag and the
    // first again to close it.
    const fill = (name: string) => haloOf(page, name).evaluate((el) => ({ style: el.getAttribute('style') ?? '', image: getComputedStyle(el).backgroundImage }))
    expect((await fill('Zero')).image).toBe('none')
    expect((await fill('OneA')).image).toBe('none')
    for (const [name, n] of [['Two', 2], ['Three', 3], ['Five', 5]] as const) {
      const { style, image } = await fill(name)
      expect(style, name).toContain('conic-gradient(in oklab from 0deg, ')
      expect(style.split('oklch(from ').length - 1, name).toBe(n + 1)
      expect(image, name).toContain('conic-gradient(')
    }

    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, theme)
      await page.waitForTimeout(400)
      await page.mouse.move(2, 2)

      // Centred on its bullet, from the ink: the disc's own against the dot's.
      for (const { name } of ROWS) {
        const box = await haloBox(page, name)
        const pad = 3
        const clip = { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad }
        const disc = await inkIn(page, clip, 8)
        // The dot: the pixels in its own solid colour (the halo behind it is a
        // wash, which no threshold against a corner could tell from it).
        const px = await pixelsIn(page, { x: box.x - 3, y: box.y - 3, width: 22, height: 22 })
        const solid = px.at(box.cx, box.cy)
        const hit: Array<[number, number]> = []
        for (let y = -5; y < 5; y += 0.25) for (let x = -5; x < 5; x += 0.25) {
          if (colourDistance(px.at(box.cx + x + 0.125, box.cy + y + 0.125), solid) < 0.03) hit.push([x, y])
        }
        expect(hit.length, `${theme} ${name}: the dot draws`).toBeGreaterThan(40)
        const [gcx, gcy] = [box.cx + hit.reduce((t, h) => t + h[0], 0) / hit.length + 0.125, box.cy + hit.reduce((t, h) => t + h[1], 0) / hit.length + 0.125]
        expect(disc, `${theme} ${name}: the halo draws`).not.toBeNull()
        const [dcx, dcy] = [(present(disc).left + present(disc).right) / 2, (present(disc).top + present(disc).bottom) / 2]
        expect(Math.abs(dcx - gcx), `${theme} ${name}: halo across`).toBeLessThanOrEqual(0.75)
        expect(Math.abs(dcy - gcy), `${theme} ${name}: halo down`).toBeLessThanOrEqual(0.75)
        // A disc, not the app's squircle: the corner of its box is bare ground,
        // and the ring at 45° is not.
        const ground = px.at(box.x - 2, box.y - 2)
        expect(colourDistance(px.at(box.x + 1.2, box.y + 1.2), ground), `${theme} ${name}: the box's corner is bare`).toBeLessThan(0.004)
        expect(colourDistance(px.at(box.cx + 5.1, box.cy + 5.1), ground), `${theme} ${name}: the ring at 45° draws`).toBeGreaterThan(0.01)
        // The size it always had: 16 px across.
        expect(present(disc).right - present(disc).left, `${theme} ${name}: width`).toBeGreaterThan(15)
        expect(present(disc).right - present(disc).left, `${theme} ${name}: width`).toBeLessThan(16.6)
      }

      // For the reader: the rows as they draw, and each halo close up (E2E_SHOTS).
      const shots = process.env['E2E_SHOTS']
      if (shots) {
        const first = present(await bulletOf(page, ROWS[0].name).boundingBox())
        const last = present(await bulletOf(page, ROWS.at(-1)?.name ?? '').boundingBox())
        await page.screenshot({ path: join(shots, `halo-rows-${theme}.png`), scale: 'device', clip: { x: first.x - 16, y: first.y - 8, width: 300, height: last.y + last.height - first.y + 16 } })
        for (const { name } of ROWS) {
          const b = await haloBox(page, name)
          await page.screenshot({ path: join(shots, `halo-${name.toLowerCase()}-${theme}.png`), scale: 'device', clip: { x: b.x - 6, y: b.y - 6, width: 28, height: 28 } })
        }
      }

      // The stops where they stand: at 12, 4 and 8 o'clock the ring is the
      // colour a row of that tag alone draws at the same point.
      const alone = async (name: string) => ringAt((await pixelsOfHalo(page, name)).px, await haloBox(page, name), 0)
      const [a, b, c] = [await alone('OneA'), await alone('OneB'), await alone('OneC')]
      const three = await pixelsOfHalo(page, 'Three')
      const near = (x: Rgb, y: Rgb) => colourDistance(x, y)
      expect(near(ringAt(three.px, three.box, 0), a), `${theme}: 12 o'clock is the first tag`).toBeLessThan(0.02)
      expect(near(ringAt(three.px, three.box, 120), b), `${theme}: 120° is the second`).toBeLessThan(0.02)
      expect(near(ringAt(three.px, three.box, 240), c), `${theme}: 240° is the third`).toBeLessThan(0.02)
      // The tags are told apart: the one-tag halos differ.
      expect(near(a, b)).toBeGreaterThan(0.02)
      expect(near(b, c)).toBeGreaterThan(0.02)

      // No seam: just left and right of 12 o'clock the ring is one colour,
      // within what the gradient moves over that span anywhere else.
      const span = 4.4
      const seam = near(ringAt(three.px, three.box, -span), ringAt(three.px, three.box, span))
      const elsewhere = Math.max(
        ...[60, 180, 300].map((at) => near(ringAt(three.px, three.box, at - span), ringAt(three.px, three.box, at + span))),
      )
      expect(seam, `${theme}: seam ${seam.toFixed(4)} against ${elsewhere.toFixed(4)} elsewhere`).toBeLessThanOrEqual(elsewhere * 1.25 + 0.004)

      // The check has teeth: a gradient without its closing stop breaks at 12.
      const { was: original, stops } = await haloOf(page, 'Three').evaluate((el) => {
        const html = el as HTMLElement
        const was = html.style.background
        const stops = was.slice(was.indexOf('from 0deg, ') + 11, was.lastIndexOf(')')).split(/, (?=oklch\(from)/)
        html.style.background = `conic-gradient(in oklab from 0deg, ${stops.slice(0, -1).join(', ')})`
        return { was, stops: stops.length }
      })
      expect(stops).toBe(4)
      const broken = await pixelsOfHalo(page, 'Three')
      const gap = near(ringAt(broken.px, broken.box, -span), ringAt(broken.px, broken.box, span))
      await haloOf(page, 'Three').evaluate((el, was) => { (el as HTMLElement).style.background = was }, original)
      expect(gap, `${theme}: an open gradient's seam ${gap.toFixed(4)}`).toBeGreaterThan(seam * 5)
    }
  } finally {
    await ws.close()
  }
})

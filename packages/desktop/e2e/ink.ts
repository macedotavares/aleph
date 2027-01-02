// Where an element draws, read from its pixels (the note of 2026-10-28: the
// Today marker sat 3.65px low beside its title, which an element's box
// couldn't show). A box holds a line's leading, a margin, a glyph's side
// bearings; the ink is what the eye lines up. Measure a mark beside text by
// its ink against the text's: the centre of a run with no ascender or
// descender ("28", capitals) against the centre of the mark's ink.

import type { Locator, Page } from 'playwright'
import { present } from '@aleph/shared'

export interface Ink {
  top: number
  bottom: number
  left: number
  right: number
}

export interface Clip {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The pixels inside `clip` that differ from its top-left corner, the
 * background, as a box in the page's CSS pixels; null when nothing draws
 * there. Read at the device's scale, so to a fraction of a CSS pixel.
 * `threshold`: how far a pixel's channels, summed, differ before it counts
 * as ink; a faint mark (a guide line) wants less than text does.
 */
export async function inkIn(page: Page, area: Clip, threshold = 60): Promise<Ink | null> {
  // Whole pixels: a clip with a fraction draws shifted by it, so one edge
  // read a pixel apart from one clip to the next, and a 1 and a 2 on one
  // line came out 1.5px apart (2026-11-07).
  const x = Math.floor(area.x)
  const y = Math.floor(area.y)
  const clip = { x, y, width: Math.ceil(area.x + area.width) - x, height: Math.ceil(area.y + area.height) - y }
  const [ink = null] = await inksIn(page, clip, [clip], threshold)
  return ink
}

/** The ink inside each of `boxes`, as `inkIn` reads one, from a single screenshot of `area`: a menu's every mark. */
export async function inksIn(page: Page, area: Clip, boxes: readonly Clip[], threshold = 60): Promise<Array<Ink | null>> {
  const x = Math.floor(area.x)
  const y = Math.floor(area.y)
  const clip = { x, y, width: Math.ceil(area.x + area.width) - x, height: Math.ceil(area.y + area.height) - y }
  const png = await page.screenshot({ clip, scale: 'device', caret: 'initial', animations: 'disabled' })
  return page.evaluate(async ({ b64, clip, boxes, threshold }) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    // The page's content policy refuses a data: fetch; the bytes decode here.
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = inPage(canvas.getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    const scale = bitmap.width / clip.width
    return boxes.map((box) => {
      const x0 = Math.max(0, Math.floor((box.x - clip.x) * scale))
      const y0 = Math.max(0, Math.floor((box.y - clip.y) * scale))
      const x1 = Math.min(bitmap.width, Math.ceil((box.x + box.width - clip.x) * scale))
      const y1 = Math.min(bitmap.height, Math.ceil((box.y + box.height - clip.y) * scale))
      const at = (x: number, y: number) => (y * bitmap.width + x) * 4
      const [r0, g0, b0] = [inPage(d[at(x0, y0)]), inPage(d[at(x0, y0) + 1]), inPage(d[at(x0, y0) + 2])]
      let top = Infinity
      let bottom = -Infinity
      let left = Infinity
      let right = -Infinity
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = at(x, y)
          if (Math.abs(inPage(d[i]) - r0) + Math.abs(inPage(d[i + 1]) - g0) + Math.abs(inPage(d[i + 2]) - b0) <= threshold) continue
          top = Math.min(top, y)
          bottom = Math.max(bottom, y + 1)
          left = Math.min(left, x)
          right = Math.max(right, x + 1)
        }
      }
      if (top === Infinity) return null
      return { top: clip.y + top / scale, bottom: clip.y + bottom / scale, left: clip.x + left / scale, right: clip.x + right / scale }
    })
  }, { b64: png.toString('base64'), clip, boxes, threshold })
}

/** Where the first run of `text` inside `within` is drawn: the box a range of it measures. */
export async function textClip(within: Locator, text: string): Promise<Clip> {
  const clip = await within.evaluate((el, text) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      const at = inPage(n.textContent).indexOf(text)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(n, at)
      range.setEnd(n, at + text.length)
      const b = range.getBoundingClientRect()
      return { x: b.x, y: b.y, width: b.width, height: b.height }
    }
    return null
  }, text)
  if (clip === null) throw new Error(`no "${text}" in the element`)
  return clip
}

/** The ink of `text`, the first run of it inside `within`. */
export async function textInk(page: Page, within: Locator, text: string): Promise<Ink> {
  const ink = await inkIn(page, await textClip(within, text))
  if (ink === null) throw new Error(`"${text}" draws nothing`)
  return ink
}

/** The ink of an element, its box and `pad` around it. */
export async function elementInk(page: Page, el: Locator, pad = 2): Promise<Ink> {
  const b = present(await el.boundingBox())
  const ink = await inkIn(page, { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad })
  if (ink === null) throw new Error('the element draws nothing')
  return ink
}

export type Rgb = readonly [number, number, number]

/**
 * The colour most of `area`'s pixels draw: a band's under its words, a
 * row's ground under its text. Read at the device's scale.
 */
export async function mainColour(page: Page, area: Clip): Promise<Rgb> {
  const x = Math.floor(area.x)
  const y = Math.floor(area.y)
  const clip = { x, y, width: Math.ceil(area.x + area.width) - x, height: Math.ceil(area.y + area.height) - y }
  const png = await page.screenshot({ clip, scale: 'device', caret: 'initial', animations: 'disabled' })
  return page.evaluate(async (b64) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = inPage(canvas.getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    const counts = new Map<number, number>()
    for (let i = 0; i < d.length; i += 4) {
      const key = (inPage(d[i]) << 16) | (inPage(d[i + 1]) << 8) | inPage(d[i + 2])
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    let best = 0
    let most = -1
    for (const [key, n] of counts) if (n > most) [best, most] = [key, n]
    return [best >> 16, (best >> 8) & 255, best & 255] as const
  }, png.toString('base64'))
}

/**
 * The colour `area` draws farthest from its ground (`mainColour`): the core
 * of a letter, where its edges blend into the ground. Read at the device's
 * scale.
 */
export async function inkColour(page: Page, area: Clip): Promise<Rgb> {
  const ground = await mainColour(page, area)
  const px = await pixelsIn(page, area)
  let core = ground
  let far = 0
  for (let y = area.y; y < area.y + area.height; y += 1 / px.scale) {
    for (let x = area.x; x < area.x + area.width; x += 1 / px.scale) {
      const c = px.at(x, y)
      const d = colourDistance(c, ground)
      if (d > far) [core, far] = [c, d]
    }
  }
  return core
}

/** Every pixel of `area` at the device's scale: `at(x, y)` takes the page's CSS px. */
export interface Pixels {
  /** The area's origin, whole CSS px: the clip actually read. */
  x: number
  y: number
  /** Device pixels a CSS px holds. */
  scale: number
  at: (cssX: number, cssY: number) => Rgb
}

/** The pixels of `area`, for a test that samples a mark at points (a gradient's seam). */
export async function pixelsIn(page: Page, area: Clip): Promise<Pixels> {
  const x = Math.floor(area.x)
  const y = Math.floor(area.y)
  const clip = { x, y, width: Math.ceil(area.x + area.width) - x, height: Math.ceil(area.y + area.height) - y }
  const png = await page.screenshot({ clip, scale: 'device', caret: 'initial', animations: 'disabled' })
  const read = await page.evaluate(async (b64) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = inPage(canvas.getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, data: Array.from(g.getImageData(0, 0, bitmap.width, bitmap.height).data) }
  }, png.toString('base64'))
  const scale = read.width / clip.width
  return {
    x,
    y,
    scale,
    at: (cssX, cssY) => {
      const px = Math.min(read.width - 1, Math.max(0, Math.floor((cssX - x) * scale)))
      const py = Math.max(0, Math.floor((cssY - y) * scale))
      const i = (py * read.width + px) * 4
      return [present(read.data[i]), present(read.data[i + 1]), present(read.data[i + 2])] as const
    },
  }
}

/** A colour in OKLab: lightness, then the two colour axes. */
function oklab(rgb: Rgb): [number, number, number] {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** A colour's lightness in OKLab: 0 black, 1 white. */
export const oklabLightness = (rgb: Rgb): number => oklab(rgb)[0]

/**
 * How far apart two colours look: their distance in OKLab, 0 to about 1.
 * About 0.02 is as little as the eye tells apart side by side.
 */
export function colourDistance(a: Rgb, b: Rgb): number {
  const [p, q] = [oklab(a), oklab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

/** How far `a`'s middle stands below `b`'s, in CSS px. */
export const centreBelow = (a: Ink, b: Ink): number => (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2

/**
 * The largest difference, in any channel of any pixel, between two
 * screenshots of the same size: 0 to 255. A layer of its own (a mask, a
 * filter) moves a pixel by a step or two, which no one sees.
 */
export async function pixelsDiffer(page: Page, a: Buffer, b: Buffer): Promise<number> {
  return page.evaluate(async ([x, y]) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const decode = async (b64: string) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const g = inPage(canvas.getContext('2d'))
      g.drawImage(bitmap, 0, 0)
      return g.getImageData(0, 0, bitmap.width, bitmap.height).data
    }
    const [da, db] = [await decode(x), await decode(y)]
    if (da.length !== db.length) return 255
    let max = 0
    for (let i = 0; i < da.length; i++) max = Math.max(max, Math.abs(inPage(da[i]) - inPage(db[i])))
    return max
  }, [a.toString('base64'), b.toString('base64')] as const)
}

/**
 * How far apart two screenshots of `clip` look through glass: the largest
 * `colourDistance` between their mean colours, over patches 20 CSS px across.
 * The bars blur what passes under them by 20px, so nothing they show is finer
 * than a patch, and a patch's mean is the colour a person sees there.
 */
export async function patchesApart(page: Page, clip: Clip, a: Buffer, b: Buffer): Promise<number> {
  const patches = (png: Buffer) =>
    page.evaluate(
      async ([b64, across]) => {
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const g = canvas.getContext('2d')
        if (g === null) throw new Error('no 2d context')
        g.drawImage(bitmap, 0, 0)
        const side = Math.round(bitmap.width / across)
        const means: Array<[number, number, number]> = []
        for (let y = 0; y + side <= bitmap.height; y += side) {
          for (let x = 0; x + side <= bitmap.width; x += side) {
            const sum: [number, number, number] = [0, 0, 0]
            g.getImageData(x, y, side, side).data.forEach((v, i) => {
              if (i % 4 < 3) sum[i % 4] = (sum[i % 4] ?? 0) + v / (side * side)
            })
            means.push(sum)
          }
        }
        return means
      },
      [png.toString('base64'), clip.width / 20] as const,
    )
  const [pa, pb] = [await patches(a), await patches(b)]
  if (pa.length === 0 || pa.length !== pb.length) throw new Error('two screenshots of one clip, at least a patch large')
  return Math.max(...pa.map((colour, i) => colourDistance(colour, present(pb[i]))))
}

/**
 * Where an element's top-left corner cuts its diagonal, in CSS px along one
 * axis from the box's corner point: from the pixels, to a fraction of one.
 * The boundary is the steepest step in colour along the diagonal, read to a
 * fraction of a pixel. A round corner of radius r cuts at
 * r × (1 − 1/√2), a squircle's at r × (1 − 2^−¼): the same cut at 1.84 times
 * the radius, which is how the app's corners keep their size (design-system
 * D137). NaN where the element has no contrast with its ground.
 */
export async function cornerCut(page: Page, box: { x: number; y: number }): Promise<number> {
  const pad = 3
  const x0 = Math.floor(box.x) - pad
  const y0 = Math.floor(box.y) - pad
  const clip = { x: x0, y: y0, width: 20, height: 20 }
  const png = await page.screenshot({ clip, scale: 'device', caret: 'initial', animations: 'disabled' })
  const { scale, along } = await page.evaluate(async (b64) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = inPage(canvas.getContext('2d'))
    g.drawImage(bitmap, 0, 0)
    const data = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    const scale = bitmap.width / 20
    const at = (x: number, y: number) => {
      const i = (y * bitmap.width + x) * 4
      return [inPage(data[i]), inPage(data[i + 1]), inPage(data[i + 2])] as const
    }
    const ground = at(0, 0)
    const along: number[] = []
    for (let k = 0; k < Math.round(17 * scale); k++) {
      const p = at(k, k)
      along.push(Math.abs(p[0] - ground[0]) + Math.abs(p[1] - ground[1]) + Math.abs(p[2] - ground[2]))
    }
    return { scale, along }
  }, png.toString('base64'))
  // The edge is the first sharp step along the diagonal: a drop shadow or a glass blur outside it changes
  // smoothly (a few units a pixel), a faint fill still steps by more, and what lies inside it (an icon, a label)
  // comes later. Sub-pixel: the three pixels round the step hold the part of the way from what is outside it to
  // what is just inside, and that part says where in them the edge falls.
  const win = along.slice(0, Math.round(15 * scale))
  const star = win.findIndex((v, k) => k > 0 && v - present(win[k - 1]) >= 8 / Math.max(1, scale / 2))
  if (star < 1) return NaN
  const before = present(win[Math.max(0, star - 2)])
  const after = Math.max(present(win[star]), present(win[star + 1]), present(win[Math.min(win.length - 1, star + 2)]))
  const total = after - before
  if (total < 8) return NaN
  let covered = 0
  for (let j = star - 1; j <= star + 1; j++) covered += Math.min(1, Math.max(0, (present(win[j]) - before) / total))
  const at = star + 2 - covered
  const offset = (box.x - Math.floor(box.x) + (box.y - Math.floor(box.y))) / 2
  return at / scale - pad - offset
}

/**
 * How heavy a glyph's strokes are, in CSS px, read from its pixels: the ink's
 * area (each device pixel's coverage, how far it stands from the ground toward
 * the glyph's own colour) over the length of its centre lines. A stroked path's
 * length is its own; a filled outline's is half its perimeter, since a stroke
 * of width w and length L has area wL and perimeter about 2L. The glyph's
 * `svg` is read with its paths' own transforms in the length, so a drawing
 * scaled down counts at the size it draws (2026-12-12: the formula bullet's
 * strokes came to 0.6 px beside the field glyphs' 1 px).
 */
export async function strokeWeight(page: Page, svg: Locator): Promise<number> {
  const b = present(await svg.boundingBox())
  const lengths = await svg.evaluate((el) => {
    let total = 0
    for (const path of Array.from(el.querySelectorAll('path'))) {
      const m = path.getScreenCTM()
      const k = m === null ? 1 : Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))
      const stroked = getComputedStyle(path).stroke !== 'none'
      total += (path.getTotalLength() * k) / (stroked ? 1 : 2)
    }
    return total
  })
  const ink = await svg.evaluate((el) => {
    const c = document.createElement('canvas').getContext('2d')
    if (c === null) throw new Error('no canvas')
    c.fillStyle = getComputedStyle(el).color
    c.fillRect(0, 0, 1, 1)
    const d = c.getImageData(0, 0, 1, 1).data
    return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0] as const
  })
  const pad = 2
  const px = await pixelsIn(page, { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad })
  const ground = px.at(b.x - pad + 0.25, b.y - pad + 0.25)
  const step = 1 / px.scale
  // The channel the ink and the ground stand farthest apart on: a coverage is the pixel's share of that gap.
  const at = (rgb: Rgb, i: number): number => present(rgb[i])
  const channel = [0, 1, 2].reduce((best, i) => (Math.abs(at(ink, i) - at(ground, i)) > Math.abs(at(ink, best) - at(ground, best)) ? i : best), 0)
  const gap = at(ink, channel) - at(ground, channel)
  let area = 0
  for (let y = b.y - pad + step / 2; y < b.y + b.height + pad; y += step) {
    for (let x = b.x - pad + step / 2; x < b.x + b.width + pad; x += step) {
      area += Math.min(1, Math.max(0, (at(px.at(x, y), channel) - at(ground, channel)) / gap)) * step * step
    }
  }
  return area / lengths
}

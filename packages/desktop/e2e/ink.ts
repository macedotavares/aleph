// Where an element draws, read from its pixels (your note of 2026-10-28: the
// Today marker sat 3.65px low beside its title, which an element's box
// couldn't show). A box holds a line's leading, a margin, a glyph's side
// bearings; the ink is what the eye lines up. Measure a mark beside text by
// its ink against the text's: the centre of a run with no ascender or
// descender ("28", capitals) against the centre of the mark's ink.

import type { Locator, Page } from 'playwright'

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
 */
export async function inkIn(page: Page, area: Clip): Promise<Ink | null> {
  // Whole pixels: a clip with a fraction draws shifted by it, so one edge
  // read a pixel apart from one clip to the next, and a 1 and a 2 on one
  // line came out 1.5px apart (2026-11-07).
  const x = Math.floor(area.x)
  const y = Math.floor(area.y)
  const clip = { x, y, width: Math.ceil(area.x + area.width) - x, height: Math.ceil(area.y + area.height) - y }
  const png = await page.screenshot({ clip, scale: 'device', caret: 'initial', animations: 'disabled' })
  return page.evaluate(async ({ b64, clip }) => {
    // The page's content policy refuses a data: fetch; the bytes decode here.
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const g = canvas.getContext('2d')!
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(0, 0, bitmap.width, bitmap.height).data
    const scale = bitmap.width / clip.width
    const [r0, g0, b0] = [d[0]!, d[1]!, d[2]!]
    let top = Infinity
    let bottom = -Infinity
    let left = Infinity
    let right = -Infinity
    for (let y = 0; y < bitmap.height; y++) {
      for (let x = 0; x < bitmap.width; x++) {
        const i = (y * bitmap.width + x) * 4
        if (Math.abs(d[i]! - r0) + Math.abs(d[i + 1]! - g0) + Math.abs(d[i + 2]! - b0) <= 60) continue
        top = Math.min(top, y)
        bottom = Math.max(bottom, y + 1)
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
      }
    }
    if (top === Infinity) return null
    return { top: clip.y + top / scale, bottom: clip.y + bottom / scale, left: clip.x + left / scale, right: clip.x + right / scale }
  }, { b64: png.toString('base64'), clip })
}

/** The ink of `text`, the first run of it inside `within`. */
export async function textInk(page: Page, within: Locator, text: string): Promise<Ink> {
  const clip = await within.evaluate((el, text) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
      const at = n.textContent!.indexOf(text)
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
  const ink = await inkIn(page, clip)
  if (ink === null) throw new Error(`"${text}" draws nothing`)
  return ink
}

/** The ink of an element, its box and `pad` around it. */
export async function elementInk(page: Page, el: Locator, pad = 2): Promise<Ink> {
  const b = (await el.boundingBox())!
  const ink = await inkIn(page, { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad })
  if (ink === null) throw new Error('the element draws nothing')
  return ink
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
    const decode = async (b64: string) => {
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const g = canvas.getContext('2d')!
      g.drawImage(bitmap, 0, 0)
      return g.getImageData(0, 0, bitmap.width, bitmap.height).data
    }
    const [da, db] = [await decode(x), await decode(y)]
    if (da.length !== db.length) return 255
    let max = 0
    for (let i = 0; i < da.length; i++) max = Math.max(max, Math.abs(da[i]! - db[i]!))
    return max
  }, [a.toString('base64'), b.toString('base64')] as const)
}

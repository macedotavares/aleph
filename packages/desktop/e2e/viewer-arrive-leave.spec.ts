// The image and PDF viewers arrive and leave as every overlay does
// (design-system D29, D94 and D130; U4 I1). The backdrop fades in over `base`
// while the picture or the sheet grows from the press that opened it, and
// closing leaves an inert copy that fades out over `quick` while the surface
// shrinks back towards that point, a PDF's pages among its pictures. Under
// reduced motion both are fades and nothing scales. Each painted frame is read
// after layout and before paint, so a viewer that shows at full strength in one
// frame, or a copy that never shows, is seen as it is.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { present } from '@aleph/shared'
import { gotoSection, launchWith, type Workspace } from './workspace.js'
import { pdfOf, waitForText } from './pdf-fixture.js'
import { rowOf } from './rows.js'
import { madeAt } from '../test-support/org-headings.js'

const { drawer } = madeAt('[2026-12-31 Thu 09:00]')

const ID = (n: number) => `u4i10000-0000-4000-a000-00000000000${n}`

const SOURCE = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Harbour at dusk [[file:assets/harbour.png][harbour.png]]
${drawer(ID(1))}**** Moorings
${drawer(ID(6))}*** Tide tables [[file:assets/tides.pdf][tides.pdf]]
${drawer(ID(2))}**** High water at noon
${drawer(ID(3), ':KIND: quote\n:NOTER_PAGE: 1\n:NOTER_DOCUMENT: assets/tides.pdf\n')}*** Ferry times
${drawer(ID(4))}*** Charts [[file:assets/charts.pdf][charts.pdf]]
${drawer(ID(5))}`

const IMAGE = 'assets/harbour.png'
const TIDES = 'assets/tides.pdf'
const CHARTS = 'assets/charts.pdf'

/** A surface's scale and the point it grows from, in the window's coordinates. */
interface Surface {
  scale: number
  x: number
  y: number
}

/** A leaving copy of a viewer. */
interface Copy {
  opacity: number
  /** The picture's or the sheet's scale. */
  scale: number
  /** Whether the copy's picture is drawn; null for a sheet. */
  picture: boolean | null
  /** The transform of the sheet and the names of its animations; null for a picture. */
  sheet: { transform: string; animations: string[] } | null
}

/** What one painted frame shows of the viewers. */
interface Frame {
  /** Milliseconds from the next mousedown or keydown; negative before it. */
  t: number
  /** Viewers live in the document. */
  live: number
  /** The first live viewer's opacity. */
  opacity: number
  surface: Surface | null
  copies: Copy[]
}

interface Read {
  frames: Frame[]
  /** Whether the first copy with a sheet held ink on its first page; null with no such copy. */
  ink: boolean | null
}

declare global {
  interface Window {
    /** The shadow roots made since `install`: the leaving copies play in one of them. */
    viewerRoots?: ShadowRoot[]
    /** Whether a page's canvas holds ink in its top 15%. */
    viewerInk?: (canvas: HTMLCanvasElement) => boolean
    /** The frames the sampler is reading. */
    viewerFrames?: Promise<Read>
  }
}

/** Keeps every shadow root made from now on, and the reading of a page's ink. Run before any overlay closes. */
async function install(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.viewerInk = (canvas) => {
      const ctx = canvas.getContext('2d')
      if (ctx === null || canvas.width === 0 || canvas.height === 0) return false
      const { data } = ctx.getImageData(0, 0, canvas.width, Math.ceil(canvas.height * 0.15))
      // A blank canvas is transparent black, so ink is a dark pixel that was painted.
      for (let i = 0; i < data.length; i += 4) if ((data[i + 3] ?? 0) > 0 && (data[i] ?? 255) < 128) return true
      return false
    }
    const roots: ShadowRoot[] = []
    window.viewerRoots = roots
    const attach = Element.prototype.attachShadow
    Element.prototype.attachShadow = function (init) {
      const root = attach.call(this, init)
      roots.push(root)
      return root
    }
  })
}

/**
 * Starts reading every painted frame for `ms`: a 1 px probe changes width on
 * every animation frame, and a ResizeObserver made last reads the page when it
 * sees the change. Times count from the next keydown or mousedown.
 */
async function startFrames(page: Page, ms = 600): Promise<void> {
  await page.evaluate((ms) => {
    window.viewerFrames = new Promise<Read>((resolve) => {
      const frames: Array<Omit<Frame, 't'> & { at: number }> = []
      let ink: boolean | null = null
      let pressAt = Infinity
      const note = () => {
        if (pressAt === Infinity) pressAt = performance.now()
      }
      window.addEventListener('keydown', note, { capture: true })
      window.addEventListener('mousedown', note, { capture: true })
      const scaleOf = (el: Element) => {
        const { scale } = getComputedStyle(el)
        return scale === 'none' ? 1 : Number.parseFloat(scale)
      }
      const sheetScale = (el: Element) => {
        const { transform } = getComputedStyle(el)
        return transform === 'none' ? 1 : new DOMMatrix(transform).a
      }
      const surfaceOf = (viewer: Element): Surface | null => {
        const picture = viewer.querySelector('.attachment-lightbox-image')
        const sheet = viewer.querySelector<HTMLElement>('.pdf-viewer')
        const el = picture ?? sheet
        if (el === null) return null
        const [x = NaN, y = NaN] = getComputedStyle(el).transformOrigin.split(' ').map(Number.parseFloat)
        // The picture's box is at the window's corner; the sheet's is where it is laid out.
        if (sheet === null) return { scale: scaleOf(el), x, y }
        return { scale: sheetScale(sheet), x: x + sheet.offsetLeft, y: y + sheet.offsetTop }
      }
      const copyOf = (viewer: Element): Copy => {
        const picture = viewer.querySelector<HTMLImageElement>('.attachment-lightbox-image')
        const sheet = viewer.querySelector('.pdf-viewer')
        return {
          opacity: Number(getComputedStyle(viewer).opacity),
          scale: picture !== null ? scaleOf(picture) : sheet !== null ? sheetScale(sheet) : NaN,
          picture: picture === null ? null : picture.complete && picture.naturalWidth > 0,
          sheet:
            sheet === null
              ? null
              : {
                  transform: getComputedStyle(sheet).transform,
                  animations: sheet.getAnimations().map((a) => (a instanceof CSSAnimation ? a.animationName : '')),
                },
        }
      }
      const start = performance.now()
      const probe = document.createElement('div')
      probe.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px;pointer-events:none'
      document.body.appendChild(probe)
      const ro = new ResizeObserver(() => {
        const now = performance.now()
        const live = document.querySelectorAll('.attachment-lightbox')
        const first = live[0]
        const copies: Element[] = []
        for (const root of window.viewerRoots ?? []) {
          if (!(root.host as HTMLElement).inert) continue
          copies.push(...[...root.children].filter((child) => child.matches('.attachment-lightbox')))
        }
        frames.push({
          at: now,
          live: live.length,
          opacity: first === undefined ? NaN : Number(getComputedStyle(first).opacity),
          surface: first === undefined ? null : surfaceOf(first),
          copies: copies.map(copyOf),
        })
        const canvas = copies[0]?.querySelector<HTMLCanvasElement>('.pdf-viewer canvas')
        if (ink === null && canvas) ink = window.viewerInk?.(canvas) ?? false
        if (now - start > ms) {
          ro.disconnect()
          probe.remove()
          window.removeEventListener('keydown', note, { capture: true })
          window.removeEventListener('mousedown', note, { capture: true })
          resolve({ ink, frames: frames.map(({ at, ...rest }) => ({ t: at - pressAt, ...rest })) })
        }
      })
      ro.observe(probe)
      const flip = () => {
        probe.style.width = probe.style.width === '1px' ? '2px' : '1px'
        if (performance.now() - start < ms + 50) requestAnimationFrame(flip)
      }
      requestAnimationFrame(flip)
    })
  }, ms + 80)
  // A few frames in place before the gesture.
  await page.waitForTimeout(80)
}

/** Runs `gesture` while the frames are read, and returns them. */
async function framesOf(page: Page, gesture: () => Promise<unknown>, ms = 600): Promise<Read> {
  await startFrames(page, ms)
  await gesture()
  return present(await page.evaluate(() => window.viewerFrames))
}

const round = (n: number) => Math.round(n * 1000) / 1000
const brief = (frames: Frame[]) =>
  JSON.stringify(
    frames.map((f) => [
      Math.round(f.t),
      f.live,
      round(f.opacity),
      f.surface === null ? null : [round(f.surface.scale), Math.round(f.surface.x), Math.round(f.surface.y)],
      f.copies.map((c) => [round(c.opacity), round(c.scale), c.picture, c.sheet]),
    ]),
  )

const midFade = (opacity: number) => opacity > 0.05 && opacity < 0.95
const midPop = (scale: number) => scale > 0.9699 && scale < 0.995

/** The frames from the first that shows a live viewer, and that frame's time. */
function shownFrom(frames: Frame[]): { shown: Frame[]; t0: number } {
  const from = frames.findIndex((f) => f.live > 0)
  expect(from, `the viewer never showed: ${brief(frames)}`).toBeGreaterThanOrEqual(0)
  return { shown: frames.slice(from), t0: present(frames[from]).t }
}

/** The viewer grows in from `at`: fading and growing early, its origin on the press from the first frame, at rest after 250 ms. */
function expectGrowsIn(frames: Frame[], at: { x: number; y: number }): void {
  const detail = `from ${Math.round(at.x)},${Math.round(at.y)}: ${brief(frames)}`
  const { shown, t0 } = shownFrom(frames)
  expect(
    shown.some((f) => f.t < t0 + 150 && midFade(f.opacity)),
    detail,
  ).toBe(true)
  expect(
    shown.some((f) => f.t < t0 + 120 && f.surface !== null && midPop(f.surface.scale)),
    detail,
  ).toBe(true)
  for (const f of shown) {
    expect(f.live, detail).toBe(1)
    const surface = present(f.surface)
    expect(Math.abs(surface.x - at.x), detail).toBeLessThanOrEqual(1)
    expect(Math.abs(surface.y - at.y), detail).toBeLessThanOrEqual(1)
  }
  for (const f of shown.filter((f) => f.t > t0 + 250)) {
    expect(f.opacity, detail).toBe(1)
    expect(present(f.surface).scale, detail).toBeCloseTo(1, 4)
  }
}

/** The viewer leaves by one copy, which fades and shrinks over `quick` and is gone by 250 ms. */
function expectLeaves({ frames }: Read): void {
  const detail = brief(frames)
  const after = frames.filter((f) => f.t >= 0)
  expect(after.length, detail).toBeGreaterThan(10)
  for (const f of after) expect(f.live, detail).toBe(0)
  const first = present(after[0])
  expect(first.copies, detail).toHaveLength(1)
  expect(present(first.copies[0]).picture, detail).not.toBe(false)
  expect(
    after.some((f) => f.t < 100 && f.copies.length === 1 && midFade(present(f.copies[0]).opacity) && midPop(present(f.copies[0]).scale)),
    detail,
  ).toBe(true)
  for (const f of after.filter((f) => f.t >= 250)) expect(f.copies, detail).toHaveLength(0)
}

/** Until a box stops moving: a figure grows open, and a hoisted title flies in (D45). */
async function untilStill(locator: Locator): Promise<void> {
  let last = ''
  await expect
    .poll(
      async () => {
        const box = JSON.stringify(await locator.boundingBox())
        const still = box === last
        last = box
        return still
      },
      { intervals: [100] },
    )
    .toBe(true)
}

/** The app with the four rows on the Notebook, its files written first. */
async function open(): Promise<Workspace> {
  const ws = await launchWith(SOURCE)
  const { page } = ws
  await install(page)
  const picture = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 800
    const g = canvas.getContext('2d')
    if (g === null) throw new Error('no canvas')
    g.fillStyle = '#152a52'
    g.fillRect(0, 0, 1200, 800)
    g.fillStyle = '#c8d4e8'
    g.fillRect(0, 320, 1200, 160)
    return canvas.toDataURL('image/png')
  })
  const assets = join(ws.dir, 'assets')
  mkdirSync(assets, { recursive: true })
  writeFileSync(join(assets, 'harbour.png'), Buffer.from(present(picture.split(',')[1]), 'base64'))
  writeFileSync(join(assets, 'tides.pdf'), pdfOf([['High water at noon'], ['Low water at six']]))
  writeFileSync(join(assets, 'charts.pdf'), pdfOf(Array.from({ length: 40 }, (_, i) => [`Chart ${i + 1}`])))
  await gotoSection(page, 'Notebook')
  return ws
}

const chipIn = (page: Page, row: number, path: string) => rowOf(page, ID(row)).locator(`.file-chip[data-file-path="${path}"]`).first()
const viewer = (page: Page) => page.locator('.attachment-lightbox')

/** Opens a row's figure by its chip and waits for it to stand still. */
async function openFigure(page: Page, row: number, path: string, figure: string): Promise<Locator> {
  await chipIn(page, row, path).click()
  const shown = page.locator(figure).first()
  await expect(shown).toBeVisible()
  await untilStill(shown)
  return shown
}

/** The point 30% across and 40% down `target`. */
async function pointIn(target: Locator): Promise<{ x: number; y: number }> {
  const box = present(await target.boundingBox())
  return { x: Math.round(box.x + box.width * 0.3), y: Math.round(box.y + box.height * 0.4) }
}

/** The middle of `target`. */
async function middleOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = present(await target.boundingBox())
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The image viewer open from the figure of row 1, at rest. */
async function openImage(page: Page): Promise<void> {
  const figure = await openFigure(page, 1, IMAGE, '.attachment-image img')
  const at = await pointIn(figure)
  await page.mouse.click(at.x, at.y)
  await expect(viewer(page)).toBeVisible()
  await page.waitForTimeout(500)
}

test('the image viewer grows in from the point of the press', async () => {
  const ws = await open()
  try {
    const { page } = ws
    const figure = await openFigure(page, 1, IMAGE, '.attachment-image img')
    const at = await pointIn(figure)
    const { frames } = await framesOf(page, () => page.mouse.click(at.x, at.y))
    expectGrowsIn(frames, at)
  } finally {
    await ws.close()
  }
})

test('Escape takes the image viewer by a copy that fades', async () => {
  const ws = await open()
  try {
    const { page } = ws
    await openImage(page)
    expectLeaves(await framesOf(page, () => page.keyboard.press('Escape')))
  } finally {
    await ws.close()
  }
})

test('the × takes the image viewer by a copy that fades', async () => {
  const ws = await open()
  try {
    const { page } = ws
    await openImage(page)
    expectLeaves(await framesOf(page, () => page.locator('.attachment-lightbox-close').click()))
  } finally {
    await ws.close()
  }
})

test('a click beside the picture takes the image viewer by a copy that fades', async () => {
  const ws = await open()
  try {
    const { page } = ws
    await openImage(page)
    const height = await page.evaluate(() => window.innerHeight)
    expectLeaves(await framesOf(page, () => page.mouse.click(20, height / 2)))
  } finally {
    await ws.close()
  }
})

test('the PDF viewer grows in from the point of the press on its figure', async () => {
  const ws = await open()
  try {
    const { page } = ws
    const figure = await openFigure(page, 2, TIDES, '.attachment-figure--pdf canvas')
    const at = await pointIn(figure)
    const { frames } = await framesOf(page, () => page.mouse.click(at.x, at.y))
    expectGrowsIn(frames, at)
  } finally {
    await ws.close()
  }
})

test("Escape takes the PDF viewer by a copy that keeps its pages' pictures", async () => {
  const ws = await open()
  try {
    const { page } = ws
    const figure = await openFigure(page, 2, TIDES, '.attachment-figure--pdf canvas')
    await figure.click()
    await waitForText(page, 1, 'High water at noon')
    await expect
      .poll(() =>
        page
          .locator('.pdf-viewer canvas')
          .first()
          .evaluate((el) => window.viewerInk?.(el as HTMLCanvasElement) ?? false),
      )
      .toBe(true)
    await page.waitForTimeout(400)
    const read = await framesOf(page, () => page.keyboard.press('Escape'))
    expectLeaves(read)
    const detail = brief(read.frames)
    const first = present(read.frames.find((f) => f.copies.length > 0))
    expect(present(present(first.copies[0]).sheet).animations, detail).toEqual(['aleph-leave'])
    expect(read.ink, detail).toBe(true)
  } finally {
    await ws.close()
  }
})

test("the PDF viewer grows in from a clipping's arrow", async () => {
  const ws = await open()
  try {
    const { page } = ws
    const arrow = rowOf(page, ID(3)).locator('.quote-page-mark')
    if (!(await arrow.isVisible())) await rowOf(page, ID(2)).locator('.outline-item-bullet').first().click()
    await expect(arrow).toBeVisible()
    await untilStill(arrow)
    const at = await middleOf(arrow)
    const { frames } = await framesOf(page, () => page.mouse.click(at.x, at.y))
    expectGrowsIn(frames, at)
  } finally {
    await ws.close()
  }
})

test("Quick Look grows the picture from the row's chip and Space takes it by a copy", async () => {
  const ws = await open()
  try {
    const { page } = ws
    await rowOf(page, ID(1))
      .locator('.block-editor-input')
      .first()
      .click({ modifiers: ['ControlOrMeta'], position: { x: 4, y: 6 } })
    await expect(page.locator('.outline-item-row.is-selected')).toHaveCount(1)
    const at = await middleOf(chipIn(page, 1, IMAGE))
    const { frames } = await framesOf(page, () => page.keyboard.press('Space'))
    expectGrowsIn(frames, at)
    expectLeaves(await framesOf(page, () => page.keyboard.press('Space')))
  } finally {
    await ws.close()
  }
})

test("a title's image chip grows the picture from the chip's middle", async () => {
  const ws = await open()
  try {
    const { page } = ws
    await rowOf(page, ID(1)).locator('.outline-item-bullet').first().dblclick()
    const chip = page.locator(`.app-main:not(.app-main--side) .hoist-title .file-chip[data-file-path="${IMAGE}"]`)
    await expect(chip).toBeVisible()
    await untilStill(chip)
    const at = await middleOf(chip)
    const { frames } = await framesOf(page, () => page.mouse.click(at.x, at.y), 900)
    expectGrowsIn(frames, at)
  } finally {
    await ws.close()
  }
})

test('under reduced motion the image viewer fades in and out and does not scale', async () => {
  const ws = await open()
  try {
    const { page } = ws
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const figure = await openFigure(page, 1, IMAGE, '.attachment-image img')
    const at = await pointIn(figure)
    const { frames } = await framesOf(page, () => page.mouse.click(at.x, at.y))
    const detail = brief(frames)
    const { shown, t0 } = shownFrom(frames)
    expect(
      shown.some((f) => f.t < t0 + 100 && midFade(f.opacity)),
      detail,
    ).toBe(true)
    for (const f of shown) expect(present(f.surface).scale, detail).toBe(1)
    for (const f of shown.filter((f) => f.t >= t0 + 200)) expect(f.opacity, detail).toBe(1)

    const left = await framesOf(page, () => page.keyboard.press('Escape'))
    const after = left.frames.filter((f) => f.t >= 0)
    const leftDetail = brief(left.frames)
    for (const f of after) expect(f.live, leftDetail).toBe(0)
    expect(
      after.some((f) => f.copies.length === 1 && midFade(present(f.copies[0]).opacity)),
      leftDetail,
    ).toBe(true)
    for (const f of after) for (const c of f.copies) expect(c.scale, leftDetail).toBe(1)
    for (const f of after.filter((f) => f.t >= 200)) expect(f.copies, leftDetail).toHaveLength(0)
  } finally {
    await ws.close()
  }
})

test('the copy of a long PDF holds no frame back as the viewer closes', async () => {
  const ws = await open()
  try {
    const { page } = ws
    const figure = await openFigure(page, 5, CHARTS, '.attachment-figure--pdf canvas')
    await figure.click()
    await waitForText(page, 1, 'Chart 1')
    const field = page.locator('.pdf-viewer-page-input')
    await field.fill('20')
    await field.press('Enter')
    await waitForText(page, 20, 'Chart 20')
    await page.waitForTimeout(500)
    const { frames } = await framesOf(page, () => page.locator('.attachment-lightbox-close').click())
    // The frame the viewer goes in, which is the copy's first.
    const at = frames.findIndex((f) => f.copies.length > 0 || (f.t >= 0 && f.live === 0))
    const detail = brief(frames)
    expect(at, detail).toBeGreaterThan(0)
    expect(present(frames[at]).t - present(frames[at - 1]).t, detail).toBeLessThan(50)
  } finally {
    await ws.close()
  }
})

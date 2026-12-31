// The image viewer zooms and pans (2026-11-17: zoom and pan the images in the
// viewer; `AttachmentLightbox`, `useZoomPan`,
// `lib/zoom-pan.ts`): whole at its fit, a long page's picture fitted to the
// width; a click zooms in and Alt-click out, and they, the bar and Cmd+= and
// Cmd+- go by round levels; a pinch and the wheel zoom continuously; a drag
// moves a picture bigger than the window; a click on the picture keeps it
// open, one beside it closes.

import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection, launchWith } from './workspace.js'
import { present } from '@aleph/shared'
import { madeAt } from '../test-support/org-headings.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const { drawer } = madeAt(STAMP, STAMP)
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Alpha
${drawer('iv000000-0000-4000-a000-000000000001')}`

const MARGIN = 24

/** The scales a step goes to. */
const LEVELS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 5, 6, 8]
/** The level `steps` up from `scale`, or down when negative. */
function levelFrom(scale: number, steps: number): number {
  let at = scale
  for (let i = 0; i < Math.abs(steps); i++) {
    const next = steps > 0
      ? LEVELS.find((l) => (l === 1 ? l > at + 0.001 : l >= at * 1.1 - 0.001))
      : [...LEVELS].reverse().find((l) => (l === 1 ? l < at - 0.001 : l <= at / 1.1 + 0.001))
    at = present(next)
  }
  return at
}

/** Within a pixel: a mouse event's position reaches the page in whole pixels. */
const near = (a: number, b: number) => { expect(Math.abs(a - b)).toBeLessThan(1.5) }

/** Pastes a PNG of `width` × `height`, drawn on a canvas, onto a new row of Home. */
async function pasteImage(page: Page, name: string, width: number, height: number): Promise<void> {
  await gotoSection(page, 'Notebook')
  await page.locator('.outline-item-add-row').first().click()
  await page.locator('.block-editor-input:focus').waitFor()
  await page.waitForTimeout(400)
  await page.evaluate(
    async ({ name, width, height }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const g = inPage(canvas.getContext('2d'))
      const grad = g.createLinearGradient(0, 0, width, height)
      grad.addColorStop(0, '#2a6')
      grad.addColorStop(1, '#a26')
      g.fillStyle = grad
      g.fillRect(0, 0, width, height)
      const blob = await new Promise<Blob>((resolve) => { canvas.toBlob((b) => { resolve(inPage(b)) }, 'image/png') })
      const dt = new DataTransfer()
      dt.items.add(new File([blob], name, { type: 'image/png' }))
      inPage(document.activeElement).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    },
    { name, width, height },
  )
}

interface Box { x: number; y: number; width: number; height: number }

const picture = (page: Page) => page.locator('.attachment-lightbox-image')
const box = async (page: Page): Promise<Box> => present(await picture(page).boundingBox())
const percent = (page: Page) => page.locator('.attachment-lightbox .zoom-controls-value')
/**
 * The image at rest: every ease on it has ended and a frame has passed. Two
 * equal readings said so before, and a frame held up by the first draw of a
 * large picture read as rest in the middle of a step.
 */
const settled = (page: Page) =>
  page.locator('.attachment-lightbox-image').evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations().map((a) => a.finished))
    await new Promise((frame) => requestAnimationFrame(frame))
  })

/** Home with a 3000 × 2000 picture, or `width` × `height`, open in the viewer and at rest. */
async function openViewer(width = 3000, height = 2000) {
  const ws = await launchWith(ORG)
  const { page } = ws
  await pasteImage(page, 'photo.png', width, height)
  const figure = page.locator('.attachment-image img')
  await expect.poll(() => figure.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(width)
  await page.keyboard.press('Escape')
  await figure.click()
  await expect(picture(page)).toBeVisible()
  await settled(page)
  const frame = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const fit = Math.min((frame.width - 2 * MARGIN) / width, (frame.height - 2 * MARGIN) / height, 1)
  return { ws, page, frame, fit }
}

/** Zooms in `steps` times with the key, to rest. */
async function zoomInBy(page: Page, steps: number): Promise<void> {
  for (let i = 0; i < steps; i++) await page.keyboard.press('ControlOrMeta+Equal')
  await settled(page)
}

/** Where the picture's pixel under `at` is, as a fraction of its box, and that it is still under `at`. */
const pixelAt = (b: Box, at: { x: number; y: number }) => ({ x: (at.x - b.x) / b.width, y: (at.y - b.y) / b.height })
function stays(b: Box, pixel: { x: number; y: number }, at: { x: number; y: number }): void {
  near(b.x + b.width * pixel.x, at.x)
  near(b.y + b.height * pixel.y, at.y)
}

test('the picture opens whole at its fit, and the keys and the bar step as before', async () => {
  const { ws, page, frame, fit } = await openViewer()
  try {
    let b = await box(page)
    expect(b.width).toBeCloseTo(3000 * fit, 0)
    expect(b.x + b.width / 2).toBeCloseTo(frame.width / 2, 0)
    expect(b.y + b.height / 2).toBeCloseTo(frame.height / 2, 0)
    await expect(percent(page)).toHaveText(`${Math.round(fit * 100)}%`)

    // Cmd+= steps in to the next level, round the window's centre.
    await zoomInBy(page, 1)
    b = await box(page)
    expect(b.width).toBeCloseTo(3000 * levelFrom(fit, 1), 0)
    expect(b.x + b.width / 2).toBeCloseTo(frame.width / 2, 0)
    // Cmd+0 fits again; the bar's Zoom in does what Cmd+= does.
    await page.keyboard.press('ControlOrMeta+Digit0')
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(3000 * fit, 0)
    await page.locator('.attachment-lightbox .zoom-controls-btn[aria-label="Zoom in"]').click()
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(3000 * levelFrom(fit, 1), 0)
    // The bar's Zoom out goes down the same levels, to the fit.
    await page.locator('.attachment-lightbox .zoom-controls-btn[aria-label="Zoom out"]').click()
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(3000 * fit, 0)
    await zoomInBy(page, 2)
    await page.keyboard.press('ControlOrMeta+Minus')
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(3000 * levelFrom(fit, 1), 0)
    await percent(page).click()
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(3000 * fit, 0)
  } finally {
    await ws.close()
  }
})

test('a click zooms in a step round the pointer, and Alt-click out a step round it', async () => {
  const { ws, page, frame, fit } = await openViewer()
  try {
    await page.mouse.click(frame.width / 2, frame.height / 2)
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(3000 * levelFrom(fit, 1), 0)

    // Run past the window both ways, so no axis is held centred.
    await zoomInBy(page, 3)
    const at = { x: frame.width / 2 + 150, y: frame.height / 2 + 80 }
    let b = await box(page)
    let pixel = pixelAt(b, at)
    await page.mouse.click(at.x, at.y)
    await settled(page)
    let after = await box(page)
    const scale = levelFrom(fit, 4)
    expect(after.width).toBeCloseTo(3000 * levelFrom(scale, 1), 0)
    stays(after, pixel, at)

    b = after
    pixel = pixelAt(b, at)
    await page.keyboard.down('Alt')
    await page.mouse.click(at.x, at.y)
    await page.keyboard.up('Alt')
    await settled(page)
    after = await box(page)
    expect(after.width).toBeCloseTo(3000 * scale, 0)
    stays(after, pixel, at)
    await expect(page.locator('.attachment-lightbox')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('clicking in from the fit reaches exactly 100%', async () => {
  const { ws, page, frame, fit } = await openViewer()
  try {
    for (let scale = fit; scale < 1; scale = levelFrom(scale, 1)) {
      await page.mouse.click(frame.width / 2, frame.height / 2)
      await settled(page)
    }
    await expect(percent(page)).toHaveText('100%')
    expect((await box(page)).width).toBeCloseTo(3000, 0)
  } finally {
    await ws.close()
  }
})

test('the pointer on the picture is a plus, a minus with Alt, and the arrow where the step can’t go', async () => {
  // A 64 × 64 icon: its fit is 100%, the least; 800% is the most.
  const { ws, page, frame } = await openViewer(64, 64)
  try {
    const cursor = () => picture(page).evaluate((el) => getComputedStyle(el).cursor)
    await page.mouse.move(frame.width / 2, frame.height / 2)
    await expect(picture(page)).toHaveClass(/is-zoom-in/)
    expect(await cursor()).toBe('zoom-in')
    // At the least scale Alt has nowhere to go.
    await page.keyboard.down('Alt')
    await expect(picture(page)).toHaveClass(/is-no-step/)
    expect(await cursor()).toBe('default')
    await page.keyboard.up('Alt')

    await zoomInBy(page, 1)
    await page.keyboard.down('Alt')
    await expect(picture(page)).toHaveClass(/is-zoom-out/)
    expect(await cursor()).toBe('zoom-out')
    // A window that loses the keyboard never hears Alt come up.
    await page.evaluate(() => { window.dispatchEvent(new FocusEvent('blur')) })
    await expect(picture(page)).toHaveClass(/is-zoom-in/)
    await page.keyboard.up('Alt')

    // At the largest scale the plus is gone, the minus stays, and a click does nothing.
    await zoomInBy(page, 10)
    await expect(picture(page)).toHaveClass(/is-no-step/)
    expect(await cursor()).toBe('default')
    const b = await box(page)
    expect(b.width).toBeCloseTo(64 * 8, 0)
    await page.mouse.click(frame.width / 2, frame.height / 2)
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(b.width, 0)
    await page.keyboard.down('Alt')
    await expect(picture(page)).toHaveClass(/is-zoom-out/)
    await page.keyboard.up('Alt')
  } finally {
    await ws.close()
  }
})

test('a drag moves a picture bigger than the window, and its release zooms nothing', async () => {
  const { ws, page, frame, fit } = await openViewer()
  try {
    const cursor = () => picture(page).evaluate((el) => getComputedStyle(el).cursor)
    const drag = async () => {
      await page.mouse.move(frame.width / 2, frame.height / 2)
      await page.mouse.down()
      await page.mouse.move(frame.width / 2 - 120, frame.height / 2 - 80, { steps: 6 })
    }
    // A picture that fits stays where it is, with no grabbing hand.
    await drag()
    expect(await cursor()).not.toBe('grabbing')
    await page.mouse.up()
    await settled(page)
    expect((await box(page)).width).toBeCloseTo(3000 * fit, 0)

    await zoomInBy(page, 4)
    const before = await box(page)
    await drag()
    await expect.poll(cursor).toBe('grabbing')
    await page.mouse.up()
    await settled(page)
    const b = await box(page)
    expect(b.x).toBeCloseTo(before.x - 120, 0)
    expect(b.y).toBeCloseTo(before.y - 80, 0)
    expect(b.width).toBeCloseTo(before.width, 0)
    await expect.poll(cursor).toBe('zoom-in')
    await expect(page.locator('.attachment-lightbox')).toHaveCount(1)
  } finally {
    await ws.close()
  }
})

test('the wheel and a pinch zoom round the pointer, and the wheel’s horizontal motion does nothing', async () => {
  const { ws, page, frame, fit } = await openViewer()
  try {
    // A notch on the fitted picture: one step.
    await page.mouse.move(frame.width / 2, frame.height / 2)
    await page.mouse.wheel(0, -100)
    await expect.poll(async () => Math.round((await box(page)).width)).toBe(Math.round(3000 * fit * 1.25))

    await zoomInBy(page, 3)
    const at = { x: frame.width / 2 + 100, y: frame.height / 2 + 60 }
    await page.mouse.move(at.x, at.y)
    let b = await box(page)
    let pixel = pixelAt(b, at)
    const wheeled = async (dx: number, dy: number) => {
      await page.mouse.wheel(dx, dy)
      await page.waitForTimeout(200)
      return box(page)
    }
    let after = await wheeled(300, 0)
    expect(after).toEqual(b)
    after = await wheeled(300, 100)
    expect(after.width).toBeCloseTo(b.width / 1.25, 0)
    stays(after, pixel, at)

    // A pinch (the wheel with Ctrl).
    b = after
    pixel = pixelAt(b, at)
    await page.evaluate(({ x, y }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      inPage(document.querySelector('.attachment-lightbox')).dispatchEvent(
        new WheelEvent('wheel', { deltaY: -20, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true }),
      )
    }, at)
    await expect.poll(async () => Math.round((await box(page)).width)).toBe(Math.round(b.width * Math.exp(0.2)))
    stays(await box(page), pixel, at)
  } finally {
    await ws.close()
  }
})

test('a double-click is its two clicks, and a click beside the picture closes', async () => {
  const { ws, page, frame, fit } = await openViewer()
  try {
    await page.mouse.dblclick(frame.width / 2, frame.height / 2)
    await settled(page)
    await page.waitForTimeout(400)
    expect((await box(page)).width).toBeCloseTo(3000 * levelFrom(fit, 2), 0)
    await expect(page.locator('.attachment-lightbox')).toHaveCount(1)

    await page.keyboard.press('ControlOrMeta+Digit0')
    await settled(page)
    await page.mouse.click(8, frame.height / 2)
    await expect(page.locator('.attachment-lightbox')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

test('a long page’s picture opens fitted to the width, its top first', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await pasteImage(page, 'long.png', 600, 9000)
    const figure = page.locator('.attachment-image img')
    await expect.poll(() => figure.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(600)
    await page.keyboard.press('Escape')
    await figure.click()
    await expect(page.locator('.attachment-lightbox-image')).toBeVisible()
    await settled(page)
    const b = await box(page)
    expect(b.width).toBeCloseTo(600, 0)
    expect(b.y).toBeCloseTo(MARGIN, 0)
    // A drag reads down the page; the × closes.
    await page.mouse.move(b.x + b.width / 2, 600)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, 100, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => Math.round((await box(page)).y)).toBe(MARGIN - 500)
    await page.locator('.attachment-lightbox-close').click()
    await expect(page.locator('.attachment-lightbox')).toHaveCount(0)
  } finally {
    await ws.close()
  }
})

/**
 * Runs `press` in the page and reads the image in every frame of the next
 * 400 ms, before each is painted: its left edge and width, one a frame.
 */
async function framesOf(page: Page, press: 'in' | 'fit' | 'click'): Promise<string[]> {
  return page.evaluate(async (what) => {
    const image = document.querySelector<HTMLElement>('.attachment-lightbox-image')
    const zoomIn = document.querySelector<HTMLElement>('.attachment-lightbox .zoom-controls-btn[aria-label="Zoom in"]')
    if (image === null || zoomIn === null) throw new Error('the viewer is not open')
    if (what === 'in') zoomIn.click()
    else if (what === 'fit') window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', metaKey: true, bubbles: true, cancelable: true }))
    else image.dispatchEvent(new MouseEvent('click', { clientX: innerWidth / 2, clientY: innerHeight / 2, bubbles: true, cancelable: true }))
    const seen: string[] = []
    const end = performance.now() + 400
    while (performance.now() < end) {
      await new Promise((frame) => requestAnimationFrame(frame))
      const b = image.getBoundingClientRect()
      seen.push(`${b.left.toFixed(1)} ${b.width.toFixed(1)}`)
    }
    return seen
  }, press)
}

// Motion rule 7: a change of scale lands at once under reduced motion (backlog #1953).
test('a zoom step eases, and lands in the frame of the press under reduced motion', async () => {
  const ws = await launchWith(ORG)
  const { page } = ws
  try {
    await pasteImage(page, 'photo.png', 3000, 2000)
    const figure = page.locator('.attachment-image img')
    await expect.poll(() => figure.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(3000)
    await page.keyboard.press('Escape')
    await figure.click()
    await expect(page.locator('.attachment-lightbox-image')).toBeVisible()
    await settled(page)
    for (const reducedMotion of ['reduce', 'no-preference'] as const) {
      await page.emulateMedia({ reducedMotion })
      for (const press of ['in', 'fit', 'click', 'fit'] as const) {
        const before = await box(page)
        const seen = await framesOf(page, press)
        const places = new Set(seen)
        expect(seen.at(-1), `${press} changes the picture`).not.toBe(`${before.x.toFixed(1)} ${before.width.toFixed(1)}`)
        if (reducedMotion === 'reduce') expect([...places], `${press} lands at once`).toHaveLength(1)
        else expect(places.size, `${press} eases`).toBeGreaterThan(3)
      }
    }
  } finally {
    await ws.close()
  }
})

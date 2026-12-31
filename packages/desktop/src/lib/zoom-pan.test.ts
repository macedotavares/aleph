// The image viewer's zoom and pan (`zoom-pan.ts`): the fit, the limits, the
// pixel under the pointer staying put, the image held in the window.

import { describe, expect, it } from 'vitest'
import { MARGIN, canStep, fitView, holdView, overflows, panBy, scaleLimits, wheelZoomFactor, zoomTo } from './zoom-pan.js'

const frame = { width: 1280, height: 900 }

describe('the fit', () => {
  it('shows a photo whole, centred, never past 100%', () => {
    const photo = { width: 4000, height: 3000 }
    const view = fitView(photo, frame)
    expect(view.scale).toBeCloseTo((900 - 2 * MARGIN) / 3000)
    expect(view.x + (photo.width * view.scale) / 2).toBeCloseTo(640)
    expect(view.y).toBeCloseTo(MARGIN)
    const icon = { width: 64, height: 64 }
    expect(fitView(icon, frame)).toEqual({ scale: 1, x: 608, y: 418 })
  })

  it('fits a long page’s picture to the width, its top first', () => {
    const page = { width: 1265, height: 16383 }
    const view = fitView(page, frame)
    expect(view.scale).toBeCloseTo((1280 - 2 * MARGIN) / 1265)
    expect(view.y).toBe(MARGIN)
    // A phone's screenshot stays whole.
    expect(fitView({ width: 1170, height: 2532 }, frame).scale).toBeCloseTo((900 - 2 * MARGIN) / 2532)
  })

  it('fits a panorama to the height, its left first', () => {
    const wide = { width: 30000, height: 800 }
    const view = fitView(wide, frame)
    expect(view.scale).toBe(1)
    expect(view.x).toBe(MARGIN)
  })
})

describe('zooming', () => {
  const photo = { width: 4000, height: 3000 }

  it('keeps the pixel under the pointer where it was', () => {
    const fit = fitView(photo, frame)
    const at = { x: 900, y: 500 }
    const pixel = { x: (at.x - fit.x) / fit.scale, y: (at.y - fit.y) / fit.scale }
    const zoomed = zoomTo(fit, 1, at, photo, frame)
    expect(zoomed.scale).toBe(1)
    expect(zoomed.x + pixel.x * zoomed.scale).toBeCloseTo(at.x)
    expect(zoomed.y + pixel.y * zoomed.scale).toBeCloseTo(at.y)
  })

  it('stops at the whole image and at 800%', () => {
    const fit = fitView(photo, frame)
    const { min, max } = scaleLimits(photo, frame)
    expect(zoomTo(fit, 0.01, { x: 640, y: 450 }, photo, frame).scale).toBe(min)
    expect(min).toBeCloseTo(fit.scale)
    expect(zoomTo(fit, 100, { x: 640, y: 450 }, photo, frame).scale).toBe(max)
    expect(max).toBe(8)
  })

  it('says which steps can still go: none past the least and the largest scale', () => {
    const fit = fitView(photo, frame)
    const { max } = scaleLimits(photo, frame)
    // A photo's fit is its least scale.
    expect(canStep(fit, photo, frame)).toEqual({ in: true, out: false })
    expect(canStep({ ...fit, scale: 1 }, photo, frame)).toEqual({ in: true, out: true })
    expect(canStep({ ...fit, scale: max }, photo, frame)).toEqual({ in: false, out: true })
    // A long page's picture, fitted to the width, can still go out to whole.
    const page = { width: 1265, height: 16383 }
    expect(canStep(fitView(page, frame), page, frame)).toEqual({ in: true, out: true })
  })

  it('takes a pinch in small steps and a mouse wheel’s notch as one button step', () => {
    expect(wheelZoomFactor(-2)).toBeCloseTo(Math.exp(0.02))
    expect(wheelZoomFactor(-100)).toBe(1.25)
    expect(wheelZoomFactor(100)).toBe(0.8)
  })
})

describe('panning', () => {
  const photo = { width: 4000, height: 3000 }

  it('moves a zoomed image, its edges never inside the margin', () => {
    const zoomed = zoomTo(fitView(photo, frame), 1, { x: 640, y: 450 }, photo, frame)
    expect(overflows(zoomed, photo, frame)).toBe(true)
    const moved = panBy(zoomed, 100, -50, photo, frame)
    expect(moved.x).toBeCloseTo(zoomed.x + 100)
    expect(moved.y).toBeCloseTo(zoomed.y - 50)
    // Dragged far right: its left edge stops at the margin.
    expect(panBy(zoomed, 100_000, 0, photo, frame).x).toBe(MARGIN)
    // Dragged far left: its right edge stops at the margin.
    const left = panBy(zoomed, -100_000, 0, photo, frame)
    expect(left.x + photo.width).toBe(frame.width - MARGIN)
  })

  it('keeps an image that fits centred, whatever the drag', () => {
    const fit = fitView(photo, frame)
    expect(overflows(fit, photo, frame)).toBe(false)
    expect(panBy(fit, 300, 300, photo, frame)).toEqual(holdView(fit, photo, frame))
  })
})

// The image viewer's zoom and pan (`AttachmentLightbox`, 2026-11-17, your
// word: "allow users to zoom and pan the images in the viewer"). Pure:
// where an image sits in the window at a scale, kept inside the rules below.
// A view's `x` and `y` are the image's top-left corner in the window, in CSS
// pixels; its scale is CSS pixels per image pixel, 1 being 100%, the size an
// image shows at in a browser.

export interface Size {
  width: number
  height: number
}

export interface View {
  scale: number
  x: number
  y: number
}

export interface Point {
  x: number
  y: number
}

/** The room kept round an image at its fit, as the viewer always kept it. */
export const MARGIN = 24

/** The most one turn of the wheel zooms by. */
const ZOOM_STEP = 1.25

/**
 * The round scales a step goes to (a click, Alt-click, the bar's buttons,
 * Cmd+= and Cmd+-), so 100% is always on the way, as in the PDF viewer.
 */
const ZOOM_LEVELS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 5, 6, 8]

/** How near a level a scale counts as on it: a step from there goes to the next. */
const ON_LEVEL = 0.001

/**
 * The least a step zooms by: a level nearer than a tenth is passed over, so
 * a first click from a fit just under a level (66.7% under 67%) still shows.
 * 100% is never passed over, since it shows the picture's own pixels.
 */
const LEAST_STEP = 1.1

/** How far in a zoom goes: eight times the image's pixels, or four times its fit. */
const MAX_SCALE = 8

/**
 * The view an image opens at: whole in the window, never past 100%. An image
 * so tall that whole it would show at under a quarter of the window's width
 * (a picture of a long web page) fits the width instead, its top first; one
 * as wide fits the height, its left first.
 */
export function fitView(image: Size, frame: Size): View {
  const roomW = Math.max(1, frame.width - 2 * MARGIN)
  const roomH = Math.max(1, frame.height - 2 * MARGIN)
  const whole = Math.min(roomW / image.width, roomH / image.height, 1)
  const across = Math.min(roomW / image.width, 1)
  const down = Math.min(roomH / image.height, 1)
  if (whole < across / 4) {
    return { scale: across, x: (frame.width - image.width * across) / 2, y: MARGIN }
  }
  if (whole < down / 4) {
    return { scale: down, x: MARGIN, y: (frame.height - image.height * down) / 2 }
  }
  return { scale: whole, x: (frame.width - image.width * whole) / 2, y: (frame.height - image.height * whole) / 2 }
}

/** How far out and in a zoom goes: out to the whole image, in to 800% or four times the fit. */
export function scaleLimits(image: Size, frame: Size): { min: number; max: number } {
  const roomW = Math.max(1, frame.width - 2 * MARGIN)
  const roomH = Math.max(1, frame.height - 2 * MARGIN)
  const whole = Math.min(roomW / image.width, roomH / image.height, 1)
  const fit = fitView(image, frame).scale
  return { min: Math.min(whole, fit), max: Math.max(MAX_SCALE, fit * 4) }
}

/** A direction a step of the zoom goes. */
export type ZoomStep = 'in' | 'out'

/**
 * The scale one step from `scale`: the next level up or down at least
 * `LEAST_STEP` away, or 100% when it is nearer, held within `limits`, so a
 * step out past the least lands on it and a step in past the last level goes
 * to the largest.
 */
export function stepScale(scale: number, step: ZoomStep, limits: { min: number; max: number }): number {
  const next = step === 'in'
    ? ZOOM_LEVELS.find((level) => (level === 1 ? level > scale + ON_LEVEL : level >= scale * LEAST_STEP - ON_LEVEL)) ?? limits.max
    : [...ZOOM_LEVELS].reverse().find((level) => (level === 1 ? level < scale - ON_LEVEL : level <= scale / LEAST_STEP + ON_LEVEL)) ?? limits.min
  return Math.min(limits.max, Math.max(limits.min, next))
}

/** Which steps can still go from `view`: none past the limits (`scaleLimits`). */
export function canStep(view: View, image: Size, frame: Size): Record<ZoomStep, boolean> {
  const { min, max } = scaleLimits(image, frame)
  return { in: view.scale < max - 1e-6, out: view.scale > min + 1e-6 }
}

/**
 * One side of the view held in the window: an image that fits across it is
 * centred, one longer keeps its edges at or past the margin, so a pan never
 * leaves the window empty on one side while the image runs off the other.
 */
function holdAxis(pos: number, length: number, frame: number): number {
  if (length <= frame - 2 * MARGIN + 0.5) return (frame - length) / 2
  return Math.min(MARGIN, Math.max(frame - MARGIN - length, pos))
}

/** The view held inside the window (`holdAxis`, both ways). */
export function holdView(view: View, image: Size, frame: Size): View {
  return {
    scale: view.scale,
    x: holdAxis(view.x, image.width * view.scale, frame.width),
    y: holdAxis(view.y, image.height * view.scale, frame.height),
  }
}

/** The view at `scale`, within its limits, the image's pixel under `at` staying under it. */
export function zoomTo(view: View, scale: number, at: Point, image: Size, frame: Size): View {
  const { min, max } = scaleLimits(image, frame)
  const next = Math.min(max, Math.max(min, scale))
  const ratio = next / view.scale
  return holdView(
    { scale: next, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio },
    image,
    frame,
  )
}

/** The view moved by a drag or a scroll of `dx`, `dy`, held in the window. */
export function panBy(view: View, dx: number, dy: number, image: Size, frame: Size): View {
  return holdView({ scale: view.scale, x: view.x + dx, y: view.y + dy }, image, frame)
}

/** Whether the image runs past the window either way: a drag then moves it. */
export function overflows(view: View, image: Size, frame: Size): boolean {
  return image.width * view.scale > frame.width - 2 * MARGIN + 0.5 || image.height * view.scale > frame.height - 2 * MARGIN + 0.5
}

/** A wheel's turn as a zoom factor: a pinch's small steps follow it; a mouse wheel's notch is `ZOOM_STEP` at most. */
export function wheelZoomFactor(deltaY: number): number {
  return Math.min(ZOOM_STEP, Math.max(1 / ZOOM_STEP, Math.exp(-deltaY * 0.01)))
}

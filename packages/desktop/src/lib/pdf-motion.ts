// The DOM helpers behind the PDF viewer's zoom step (`hooks/usePdfZoom.ts`,
// design-system D94, U4 drift 9, Step 25b). pdf.js lays a new scale out at
// once and holds only its own top-left corner, so a step is a FLIP: read where
// a point of the pages is, let pdf.js change the scale, scroll that point back
// to where it was, then start `.pdfViewer` at a transform that shows the old
// picture and ease it to none. Everything here reads boxes in client
// coordinates, the transform of a running tween included.

import type { Point } from './zoom-pan.js'

/** A box in client coordinates. */
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** A point of one page's paper, as fractions of its box. */
export interface PagePoint {
  page: HTMLElement
  fx: number
  fy: number
}

/** A box's transform onto another: `translate(x, y) scale(s)` from `.pdfViewer`'s top-left corner. */
export interface Flip {
  s: number
  x: number
  y: number
}

/** The pane's middle, in client coordinates, the scrollbar left out. */
export function paneCentre(pane: HTMLElement): Point {
  const r = pane.getBoundingClientRect()
  return { x: r.left + pane.clientWidth / 2, y: r.top + pane.clientHeight / 2 }
}

/**
 * The page's paper, inside pdf.js's transparent border, in client
 * coordinates: where it is drawn, a running transform of an ancestor taken in.
 */
export function paperBox(page: HTMLElement): Box {
  const r = page.getBoundingClientRect()
  const k = page.offsetWidth === 0 ? 1 : r.width / page.offsetWidth
  return { left: r.left + page.clientLeft * k, top: r.top + page.clientTop * k, width: page.clientWidth * k, height: page.clientHeight * k }
}

/** The page whose paper ends below `at` (the last page when none does), and where `at` falls in it. */
export function pagePointAt(pane: HTMLElement, at: Point): PagePoint | null {
  const pages = [...pane.querySelectorAll<HTMLElement>('.pdfViewer > .page')]
  const page =
    pages.find((p) => {
      const box = paperBox(p)
      return box.top + box.height > at.y
    }) ?? pages[pages.length - 1]
  if (page === undefined) return null
  const box = paperBox(page)
  if (box.width === 0 || box.height === 0) return null
  return { page, fx: (at.x - box.left) / box.width, fy: (at.y - box.top) / box.height }
}

/** Scroll the pane so that `point` of its page is drawn at `at` again. At the document's edges the scroll clamps and the point stays short of it. */
export function holdPagePoint(pane: HTMLElement, point: PagePoint, at: Point): void {
  const box = paperBox(point.page)
  pane.scrollLeft += box.left + point.fx * box.width - at.x
  pane.scrollTop += box.top + point.fy * box.height - at.y
}

/**
 * A hidden box as wide and as tall as the pane's scrollable area now, so that a
 * transform which shrinks the pages leaves the scroll range as it is. Returns
 * the remover, which runs once.
 */
export function holdExtent(pane: HTMLElement): () => void {
  const extent = document.createElement('div')
  extent.className = 'pdf-viewer-extent'
  extent.style.width = `${pane.scrollWidth}px`
  extent.style.height = `${pane.scrollHeight}px`
  pane.appendChild(extent)
  return () => {
    extent.remove()
  }
}

/**
 * The transform that maps the box `after` onto the box `before`, written from
 * `origin`, the top-left corner of the element it is set on. Its scale, and so
 * its translation, move with one eased progress, which leaves the point of the
 * pages the step is round fixed in every frame.
 */
export function flipFrom(before: Box, after: Box, origin: Point): Flip {
  const s = before.width / after.width
  return { s, x: before.left - origin.x - s * (after.left - origin.x), y: before.top - origin.y - s * (after.top - origin.y) }
}

/** `flip` as a CSS transform. */
export function flipTransform(flip: Flip): string {
  return `translate(${flip.x}px, ${flip.y}px) scale(${flip.s})`
}

// Where a morphing text flies in from, on hoist and unhoist.
//
// Motion's shared-layout morph read the source row too late: a row about to
// be removed is measured only after React has removed the rows above it, so
// the title started about 124px above the row it came from (measured
// 2026-09-28; docs/plans/ui-polish.md, U3.1). Now the navigation records the
// leaving end's box itself, before anything moves, under the key the arriving
// end reads (`BlockTitleText`): `title:<block id>` for a hoist, from the row;
// `row:<placement id>` for an unhoist, from the title. The record lives here,
// outside React, so a hoist that remounts the outliner (a clone or a tagged
// node routes to the Library) still finds it.

interface Origin extends MorphText {
  key: string
  at: number
}

/** Where a rendering's words sit: the top-left of its glyphs, and their size. */
export interface MorphText {
  x: number
  y: number
  fontSize: number
}

// The text a morph carries, inside a row's text cell or the hoisted title.
const TEXT = '.hoist-title, .block-editor-input, .pill-widget'

/**
 * The glyphs of the text in `el` (a row's text cell, the title, or the text
 * itself). Measured on the words, so the two ends line up on what the eye
 * follows: the row's text and the title differ in padding and line height
 * as well as size. An empty text falls back to its box.
 */
export function morphText(el: Element): MorphText {
  const text = el.matches(TEXT) ? el : (el.querySelector(TEXT) ?? el)
  const range = document.createRange()
  range.selectNodeContents(text)
  const glyphs = range.getBoundingClientRect()
  const box = glyphs.width > 0 ? glyphs : text.getBoundingClientRect()
  // The first line's start: a title beside an icon flows inline, its later lines reaching further left (#2221).
  const first = glyphs.width > 0 ? range.getClientRects()[0] : undefined
  return { x: first?.left ?? box.left, y: box.top, fontSize: parseFloat(getComputedStyle(text).fontSize) }
}

// Long enough for the hoist's own fetches (breadcrumbs, the children
// prefetch) to finish before the arriving end mounts; short enough that one
// mounted by anything else later never flies in from a stale place.
const FRESH_MS = 1000

let origin: Origin | null = null

/** Record the text in `el` as where the text arriving under `key` starts. */
export function recordMorphOrigin(key: string, el: Element | null | undefined): void {
  if (!el) return
  origin = { key, ...morphText(el), at: performance.now() }
}

/** The origin recorded under `from` is where the text arriving under `to` starts. */
export function rekeyMorphOrigin(from: string, to: string): void {
  if (origin !== null && origin.key === from) origin = { ...origin, key: to }
}

/** A fresh origin recorded under `key`, if there is one. */
export function morphOrigin(key: string): MorphText | null {
  if (origin?.key !== key) return null
  if (performance.now() - origin.at > FRESH_MS) return null
  return { x: origin.x, y: origin.y, fontSize: origin.fontSize }
}

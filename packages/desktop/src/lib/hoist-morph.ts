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

interface Origin {
  key: string
  x: number
  y: number
  at: number
}

// Long enough for the hoist's own fetches (breadcrumbs, the children
// prefetch) to finish before the arriving end mounts; short enough that one
// mounted by anything else later never flies in from a stale place.
const FRESH_MS = 1000

let origin: Origin | null = null

/** Record the box `el` sits in as where the text arriving under `key` starts. */
export function recordMorphOrigin(key: string, el: Element | null | undefined): void {
  if (!el) return
  const box = el.getBoundingClientRect()
  origin = { key, x: box.left, y: box.top, at: performance.now() }
}

/** A fresh origin recorded under `key`, if there is one. */
export function morphOrigin(key: string): { x: number; y: number } | null {
  if (origin === null || origin.key !== key) return null
  if (performance.now() - origin.at > FRESH_MS) return null
  return { x: origin.x, y: origin.y }
}

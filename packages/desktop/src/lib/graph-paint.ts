// How a graph node is painted (TASKS.md, 2026-10-01): a glowing point of
// light in the dark theme, a colored glass sphere in the light one, in place
// of the flat discs. Everything here is a shared `<radialGradient>` — a
// gradient fill paints at about the cost of a flat one and needs no SVG
// filter, where a blur filter per node is exactly what the hover fix ripped
// out (2,180 GPU layers, tile memory exhausted). One def serves every node
// of its colour: stops are `var(--tag-…)` / `color-mix(...)` expressions, so
// the palette, the theme and a live appearance retint all reach them with no
// code running.
//
// GraphView gives each block node four custom properties naming its defs
// (rest and highlighted, per theme) and a halo def; graph.css picks the
// theme's pair, so the theme switch needs no JS either.

import { TAG_COLOR_NAMES, type TagColorName } from '@aleph/shared'
import { tagTintVar } from './tag-tint.js'

/** A paint key: a tag colour, or the two untinted node inks. */
export type NodePaintKey = TagColorName | 'plain' | 'muted'

export function nodePaintKey(color: TagColorName | undefined, muted: boolean): NodePaintKey {
  if (color) return color
  return muted ? 'muted' : 'plain'
}

/** The custom properties a block node carries to name its defs. */
export function nodePaintVars(key: NodePaintKey): Record<string, string> {
  return {
    '--nf-light': `url(#aleph-sphere-${key})`,
    '--nf-dark': `url(#aleph-glow-${key})`,
    '--nf-hi-light': `url(#aleph-sphere-hi-${key})`,
    '--nf-hi-dark': `url(#aleph-glow-hi-${key})`,
    '--node-halo': `url(#aleph-halo-${key})`,
    '--node-halo-hi': `url(#aleph-halo-hi-${key})`,
  }
}

/** The full tint behind a key, and the accent for an untinted highlight. */
function tintOf(key: NodePaintKey): { rest: string; hi: string } {
  if (key === 'plain') return { rest: 'var(--ink-faint)', hi: 'var(--color-accent)' }
  if (key === 'muted') return { rest: 'var(--ink-ghost)', hi: 'var(--color-accent)' }
  const t = tagTintVar(key)
  return { rest: t, hi: t }
}

const SVG = 'http://www.w3.org/2000/svg'

interface Stop {
  offset: string
  color: string
  opacity?: string
}

function radialGradient(
  id: string,
  stops: Stop[],
  focus?: { fx: string; fy: string },
): SVGRadialGradientElement {
  const grad = document.createElementNS(SVG, 'radialGradient') as SVGRadialGradientElement
  grad.setAttribute('id', id)
  // Object bounding box (the default): one def fits every node size.
  if (focus) {
    grad.setAttribute('fx', focus.fx)
    grad.setAttribute('fy', focus.fy)
  }
  for (const s of stops) {
    const stop = document.createElementNS(SVG, 'stop')
    stop.setAttribute('offset', s.offset)
    stop.setAttribute('stop-color', s.color)
    if (s.opacity !== undefined) stop.setAttribute('stop-opacity', s.opacity)
    grad.appendChild(stop)
  }
  return grad
}

/**
 * The glass sphere (light): a soft highlight high on the left shoulder, the
 * body in the node's rest colour, a gently shaded rim. Soft glass — the
 * highlight is a mix, never a white disc, so it doesn't read as gloss.
 * `base` is the disc colour the flat node had (the tint mixed into the
 * surface), so the canvas keeps its overall weight.
 */
function sphere(id: string, base: string): SVGRadialGradientElement {
  return radialGradient(
    id,
    [
      { offset: '0%', color: `color-mix(in oklab, #ffffff 55%, ${base})` },
      { offset: '38%', color: `color-mix(in oklab, #ffffff 16%, ${base})` },
      { offset: '78%', color: base },
      { offset: '100%', color: `color-mix(in oklab, var(--ink) 18%, ${base})` },
    ],
    { fx: '34%', fy: '28%' },
  )
}

/** The point of light (dark): a hot core easing into the tint, edge still lit. */
function glow(id: string, tint: string, core: string): SVGRadialGradientElement {
  return radialGradient(id, [
    { offset: '0%', color: `color-mix(in oklab, #ffffff ${core}, ${tint})` },
    { offset: '55%', color: tint },
    { offset: '100%', color: `color-mix(in oklab, ${tint} 72%, var(--surface))` },
  ])
}

/** The light the node casts (dark): the tint falling off to nothing. */
function halo(id: string, tint: string, strength: number): SVGRadialGradientElement {
  return radialGradient(id, [
    { offset: '0%', color: tint, opacity: String(strength) },
    { offset: '45%', color: tint, opacity: (strength * 0.35).toFixed(3) },
    { offset: '100%', color: tint, opacity: '0' },
  ])
}

export const NODE_PAINT_DEFS_MARK = 'data-aleph-node-paint'

/**
 * Append every node-paint def to `defs`, once. 15 keys × 6 defs ≈ 90
 * elements, none of them painted until referenced.
 */
export function appendNodePaintDefs(defs: SVGDefsElement): void {
  if (defs.hasAttribute(NODE_PAINT_DEFS_MARK)) return
  defs.setAttribute(NODE_PAINT_DEFS_MARK, 'true')
  const keys: NodePaintKey[] = [...TAG_COLOR_NAMES, 'plain', 'muted']
  for (const key of keys) {
    const { rest, hi } = tintOf(key)
    // The rest disc keeps the flat look's weight: the tint mixed into the
    // surface at the theme's step (`--graph-disc-mix`, graph.css).
    const restBase = `color-mix(in oklab, ${rest} var(--graph-disc-mix), var(--surface))`
    defs.appendChild(sphere(`aleph-sphere-${key}`, restBase))
    defs.appendChild(sphere(`aleph-sphere-hi-${key}`, hi))
    defs.appendChild(glow(`aleph-glow-${key}`, restBase, '26%'))
    defs.appendChild(glow(`aleph-glow-hi-${key}`, hi, '45%'))
    // The muted crowd casts the faintest light, so clusters don't bloom.
    const haloStrength = key === 'muted' ? 0.14 : key === 'plain' ? 0.2 : 0.3
    defs.appendChild(halo(`aleph-halo-${key}`, rest, haloStrength))
    defs.appendChild(halo(`aleph-halo-hi-${key}`, hi, 0.45))
  }
}

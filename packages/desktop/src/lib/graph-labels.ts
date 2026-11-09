// The graph's semantic zoom and label placement (TASKS.md, 2026-10-01).
//
// Zooming in stretches the space between nodes far faster than it grows the
// nodes or their labels, the way Obsidian's graph does. The camera still
// scales positions by k, but a node's radius on screen grows only by
// `nodeScreenScale(k)`, and a label is set in screen pixels, 11 to 14. So
// every step in makes more room between labels, and a label that has none at
// one zoom has it a few steps further in.
//
// Each label then fades in at the zoom from which it has that room
// (`labelZooms`), so a label on screen is one that can be read: it clears
// every visible node, and every visible label more important than itself.
// GraphView applies the numbers as the camera moves.

export const GRAPH_ZOOM_MIN = 0.2
export const GRAPH_ZOOM_MAX = 16

// Past zoom 1 a node grows as k^NODE_GROWTH: two thirds larger at 16x, where
// the space between nodes is sixteen times wider.
const NODE_GROWTH = 0.2
// How sharply the growth rate turns at zoom 1. Smooth in log space, so the
// change of pace never reads as a kink in the middle of a pinch.
const NODE_KNEE = 4

/**
 * A node's radius on screen, as a multiple of its world radius. Rides the
 * camera below zoom 1, which keeps the overview as it was, and grows slowly
 * past it.
 */
export function nodeScreenScale(k: number): number {
  const u = Math.log(k)
  const softplus = Math.log1p(Math.exp(NODE_KNEE * u)) / NODE_KNEE
  return Math.exp(u - (1 - NODE_GROWTH) * softplus)
}

export const LABEL_MIN_PX = 11
export const LABEL_MAX_PX = 14
// The zoom from which a label stops growing.
const LABEL_MAX_ZOOM = 3

/** A label's font size on screen: 11px up to zoom 1, 14px from zoom 3. */
export function labelScreenPx(k: number): number {
  const t = Math.min(1, Math.max(0, Math.log(k) / Math.log(LABEL_MAX_ZOOM)))
  return LABEL_MIN_PX + (LABEL_MAX_PX - LABEL_MIN_PX) * t
}

// From a node's edge to the top of its label, in ems of the label.
export const LABEL_GAP_EM = 0.25
// A label's line height, in ems.
export const LABEL_LINE_EM = 1.2
// From the top of a label to its first baseline, in ems.
export const LABEL_ASCENT_EM = 0.9
// Widths are measured at this size and scaled with the font.
export const LABEL_REF_PX = 12
// A label wraps at this width (at LABEL_REF_PX) onto at most two lines.
export const LABEL_MAX_WIDTH_PX = 150
export const LABEL_MAX_LINES = 2
// A label stays this far clear of a node or another label, on screen.
const CLEAR_X_PX = 4
const CLEAR_Y_PX = 1

const ELLIPSIS = '…'

/**
 * Break a label into at most `maxLines` lines no wider than `maxWidth`, by
 * words, a word too long for a line by characters, and the last line cut
 * with an ellipsis when the text runs past it.
 */
export function wrapLabel(
  text: string,
  measure: (s: string) => number,
  maxWidth = LABEL_MAX_WIDTH_PX,
  maxLines = LABEL_MAX_LINES,
): string[] {
  const words = text.trim().split(/\s+/).filter(w => w.length > 0)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let line = ''
  let i = 0
  while (i < words.length && lines.length < maxLines) {
    const word = words[i]!
    const candidate = line ? `${line} ${word}` : word
    if (measure(candidate) <= maxWidth) {
      line = candidate
      i++
      continue
    }
    if (line) {
      lines.push(line)
      line = ''
      continue
    }
    // One word wider than a whole line: as many characters as fit.
    let cut = 1
    while (cut < word.length && measure(word.slice(0, cut + 1)) <= maxWidth) cut++
    lines.push(word.slice(0, cut))
    words[i] = word.slice(cut)
  }
  if (line && lines.length < maxLines) lines.push(line)
  if (i < words.length) {
    // The text runs past the last line.
    let last = lines[lines.length - 1]!
    while (last.length > 0 && measure(last + ELLIPSIS) > maxWidth) last = last.slice(0, -1)
    lines[lines.length - 1] = last.trimEnd() + ELLIPSIS
  }
  return lines
}

// No label shows below this zoom, room or not: zoomed out, the graph reads
// as its shape, and the labels come in as the camera moves in. The default;
// the graph's tuning panel can move the floor.
export const LABEL_MIN_ZOOM = 0.6
// A label fades in from the zoom at which it has room to this many times it.
const LABEL_FADE = 1.2

/**
 * A label's opacity at zoom `k`, given the zoom from which it has room:
 * nothing until then or until the floor, whichever is further in, and fully
 * in a fifth further in. Continuous, so a label never pops, and never shown
 * before it has room.
 */
export function labelOpacity(k: number, zoom: number, floor = LABEL_MIN_ZOOM): number {
  const from = Math.max(zoom, floor)
  return Math.min(1, Math.max(0, (k / from - 1) / (LABEL_FADE - 1)))
}

/** The zoom from which a label is fully in (`labelOpacity` reaches 1). */
export function labelFullZoom(zoom: number, floor = LABEL_MIN_ZOOM): number {
  return Math.max(zoom, floor) * LABEL_FADE
}

/** A node and its label, as `labelZooms` places them. */
export interface LabelSite {
  /** World position. */
  x: number
  y: number
  /** World radius. */
  r: number
  /** The label's widest line at LABEL_REF_PX, in px. */
  width: number
  lines: number
}

// The zooms `labelZooms` tries, a geometric ladder over the camera's whole
// range: the floor below which no label shows is a display choice (and
// tunable), so placement covers every zoom the camera can reach.
const LADDER_STEPS = 96
const LADDER = Array.from({ length: LADDER_STEPS + 1 }, (_, m) => {
  const k = GRAPH_ZOOM_MIN * Math.pow(GRAPH_ZOOM_MAX / GRAPH_ZOOM_MIN, m / LADDER_STEPS)
  const px = labelScreenPx(k)
  return { k, s: nodeScreenScale(k), px, scale: px / LABEL_REF_PX }
})

// Whether `a`'s label, at ladder step `m`, runs into `b`'s node, and into
// `b`'s label too when `withLabel` is set. Screen px, relative to `a`.
function clashes(m: number, a: LabelSite, b: LabelSite, withLabel: boolean): boolean {
  const { k, s, px, scale } = LADDER[m]!
  const X = (b.x - a.x) * k
  const Y = (b.y - a.y) * k
  const ra = a.r * s
  const rb = b.r * s
  const gap = LABEL_GAP_EM * px
  const half = (a.width * scale) / 2 + CLEAR_X_PX
  const top = ra + gap - CLEAR_Y_PX
  const bottom = ra + gap + a.lines * LABEL_LINE_EM * px + CLEAR_Y_PX
  if (-half < X + rb && X - rb < half && top < Y + rb && Y - rb < bottom) return true
  if (!withLabel) return false
  const halfB = (b.width * scale) / 2
  const topB = Y + rb + gap
  const bottomB = topB + b.lines * LABEL_LINE_EM * px
  return -half < X + halfB && X - halfB < half && top < bottomB && topB < bottom
}

// The first ladder step from `from` on at which `a`'s label clears `b`:
// `from` when it already does there, past the ladder's end when it never
// does inside the camera's range. Room only grows with zoom, so a binary
// search finds it.
function firstClearStep(from: number, a: LabelSite, b: LabelSite, withLabel: boolean): number {
  if (!clashes(from, a, b, withLabel)) return from
  if (clashes(LADDER_STEPS, a, b, withLabel)) return LADDER_STEPS + 1
  let lo = from
  let hi = LADDER_STEPS
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (clashes(mid, a, b, withLabel)) lo = mid
    else hi = mid
  }
  return hi
}

/**
 * For each site, the zoom from which its label has room: 0 when it has room
 * at every zoom, Infinity when it has none within GRAPH_ZOOM_MAX.
 *
 * `sites` come most important first. A label keeps clear of every node, and
 * of the label of every site before it; a site after it waits for its own
 * room. So of two labels that would collide, the more important one shows
 * first, and the other only once the two have separated.
 *
 * Below `floor` no label shows (`labelOpacity`), so the room below it is
 * never read: a label with room at the floor reads 0, as one with room at
 * every zoom does. Placed from the floor, two nodes clash only when they
 * sit three times closer than at the camera's widest zoom out, and right
 * after Reset layout, with every node close to every other, the pairs that
 * once took 2 seconds take a fraction of it (your report, 2026-11-09).
 */
export function labelZooms(sites: readonly LabelSite[], floor = GRAPH_ZOOM_MIN): Float64Array {
  const n = sites.length
  // The last ladder step at or below the floor: room from there on reads as
  // it does from the ladder's start, once the floor applies.
  let from = 0
  while (from < LADDER_STEPS && LADDER[from + 1]!.k <= floor) from++
  const step = new Int32Array(n).fill(from)
  // Sweep by x: past a certain horizontal distance no label reaches another
  // site even at the widest zoom out read, and nothing after it in x can either.
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => sites[a]!.x - sites[b]!.x)
  const { k: k0, s: s0, scale: scale0 } = LADDER[from]!
  let reach = 0
  for (const site of sites) {
    reach = Math.max(reach, (site.width * scale0) / 2 + CLEAR_X_PX, site.r * s0)
  }
  const reachWorld = (2 * reach) / k0
  for (let oi = 0; oi < n; oi++) {
    const i = order[oi]!
    const a = sites[i]!
    for (let oj = oi + 1; oj < n; oj++) {
      const j = order[oj]!
      const b = sites[j]!
      if (b.x - a.x >= reachWorld) break
      // `hi` is the more important of the two.
      const hi = i < j ? i : j
      const lo = i < j ? j : i
      const sh = sites[hi]!
      const sl = sites[lo]!
      step[hi] = Math.max(step[hi]!, firstClearStep(from, sh, sl, false))
      step[lo] = Math.max(step[lo]!, firstClearStep(from, sl, sh, true))
    }
  }
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const m = step[i]!
    out[i] = m === from ? 0 : m > LADDER_STEPS ? Infinity : LADDER[m]!.k
  }
  return out
}

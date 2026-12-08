// The Map's pins grouped by zoom (docs/plans/map-section.md, part 3), from
// Atlante's grouping (`src/lib/map/clusters.ts` there): pins that would touch
// at a zoom join into one group pin showing the sum of their counts.
//
// A level every eighth of a zoom, from the map's deepest zoom out to zoom 0,
// each built from the level above it, so the groups nest: zooming in only
// splits a group, zooming out only joins groups, and every pin comes out of
// the group that held it. Positions are world pixels, so a pan never
// regroups. A level is kept while the zoom strays a quarter step past its
// edges, so a wobbling pinch doesn't flip between two. Levels are built in
// slices of 4 ms, so the map keeps its frames.

import { present, type MapPin } from '@aleph/shared'

/** One marker on the map: a place's pin, or a group of them at its places' centre. `members[0]` leads it. */
export interface PinGroup {
  members: MapPin[]
  lng: number
  lat: number
  /** The members' notes, summed: the group's number. */
  notes: number
}

/** Zoom precision for grouping: one level a step. */
export const ZOOM_STEP = 1 / 8
/** The map's deepest zoom, where level 0 sits. */
export const TOP_ZOOM = 18
const LAST = Math.round(TOP_ZOOM / ZOOM_STEP)
/** How far the zoom may stray past a level's edges before the level changes. */
const HYSTERESIS = ZOOM_STEP / 4

/** The pins' footprints on screen, in px (`map.css`): a pin's capsule, a dot, the gap kept between them, room for their surface rings. */
export const FOOTPRINT = { height: 26, min: 26, perDigit: 9, padding: 16, dot: 10, gap: 4 } as const

/** A level's zoom. Level 0 is the map's deepest zoom; each level below it is one step further out. */
export function levelZoom(level: number): number {
  return TOP_ZOOM - level * ZOOM_STEP
}

/**
 * The level whose groups to show at a zoom: the nearest one at or below it,
 * so it errs towards grouping and pins never overlap. Keeps `current` while
 * the zoom stays within a quarter step of it.
 */
export function levelFor(zoom: number, current: number | null = null): number {
  if (zoom >= TOP_ZOOM) return 0
  if (current !== null) {
    const low = current === LAST ? -Infinity : levelZoom(current)
    const high = current === 0 ? Infinity : levelZoom(current) + ZOOM_STEP
    if (zoom >= low - HYSTERESIS && zoom < high + HYSTERESIS) return current
  }
  return Math.min(LAST, Math.max(0, Math.ceil((TOP_ZOOM - zoom) / ZOOM_STEP - 1e-9)))
}

/** Web Mercator on a unit square; times 512 × 2^zoom it is MapLibre's world px at that zoom. */
function unitPx(lng: number, lat: number): [number, number] {
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return [(lng + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)]
}

function unitLngLat(x: number, y: number): [number, number] {
  return [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI]
}

/** A marker's size on screen: a pin's capsule widens with its number's digits; a place with no notes is a dot. */
export function footprint(notes: number, group: boolean): { w: number; h: number } {
  if (notes === 0) return group ? { w: FOOTPRINT.dot + 4, h: FOOTPRINT.dot + 4 } : { w: FOOTPRINT.dot, h: FOOTPRINT.dot }
  const digits = notes.toLocaleString().length
  return { w: Math.max(FOOTPRINT.min, FOOTPRINT.padding + FOOTPRINT.perDigit * digits), h: FOOTPRINT.height }
}

/** The most notes first, then by id: the place that leads a group and keeps its place. */
export function byRank(a: MapPin, b: MapPin): number {
  return b.notes - a.notes || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/** A group while levels are built: its places (lead first), the sums of their unit positions, the lead's rank, the notes. */
interface Node {
  members: MapPin[]
  sx: number
  sy: number
  rank: number
  notes: number
}

/**
 * One level from the level above it: each group of the finer level, in rank
 * order, joins the nearest group its marker would touch at this zoom, or
 * stays a group of its own. A joined group sits at its places' centre; when
 * that move makes it touch another, the two join.
 */
function mergeLevel(entries: Node[], zoom: number): Node[] {
  const n = entries.length
  if (n < 2) return entries
  const size = 512 * 2 ** zoom
  const xs = new Float64Array(n)
  const ys = new Float64Array(n)
  const ws = new Float64Array(n)
  const hs = new Float64Array(n)
  const nodes: Array<Node | null> = [...entries]
  let minX = Infinity
  let minY = Infinity
  let maxY = -Infinity
  let widest = 0
  for (let i = 0; i < n; i++) {
    const e = entries[i]
    if (e === undefined) continue
    const count = e.members.length
    const { w, h } = footprint(e.notes, count > 1)
    xs[i] = (e.sx / count) * size
    ys[i] = (e.sy / count) * size
    ws[i] = w
    hs[i] = h
    widest = Math.max(widest, w)
    minX = Math.min(minX, Number(xs[i]))
    minY = Math.min(minY, Number(ys[i]))
    maxY = Math.max(maxY, Number(ys[i]))
  }
  // Room for a group's number growing past the widest member's.
  widest += FOOTPRINT.perDigit * 2
  // A grid as wide as the widest footprint: two markers can only touch from neighbouring cells.
  const cellW = widest + FOOTPRINT.gap
  const cellH = FOOTPRINT.height + FOOTPRINT.gap
  const ox = minX - 2 * cellW
  const oy = minY - 2 * cellH
  const row = Math.ceil((maxY - oy) / cellH) + 4
  const grid = new Map<number, number[]>()
  const cells = new Float64Array(n)
  const place = (i: number) => {
    const key = Math.floor((Number(xs[i]) - ox) / cellW) * row + Math.floor((Number(ys[i]) - oy) / cellH)
    cells[i] = key
    const list = grid.get(key)
    if (list) list.push(i)
    else grid.set(key, [i])
  }
  const lift = (i: number) => {
    const list = grid.get(Number(cells[i]))
    list?.splice(list.indexOf(i), 1)
  }
  /** The nearest marker touching one at (x, y) of size w × h, skipping one; searched in the nine cells around it. */
  const nearestTouching = (x: number, y: number, w: number, h: number, skip: number): number => {
    const cx = Math.floor((x - ox) / cellW)
    const cy = Math.floor((y - oy) / cellH)
    let best = -1
    let bestD = Infinity
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = grid.get((cx + a) * row + cy + b)
        if (!list) continue
        for (const m of list) {
          const dx = Number(xs[m]) - x
          const dy = Number(ys[m]) - y
          if (m === skip || Math.abs(dx) >= (Number(ws[m]) + w) / 2 + FOOTPRINT.gap || Math.abs(dy) >= (Number(hs[m]) + h) / 2 + FOOTPRINT.gap) continue
          if (dx * dx + dy * dy < bestD) {
            best = m
            bestD = dx * dx + dy * dy
          }
        }
      }
    }
    return best
  }

  let merged = false
  const kept: number[] = []
  for (let i = 0; i < n; i++) {
    const target = nearestTouching(Number(xs[i]), Number(ys[i]), Number(ws[i]), Number(hs[i]), -1)
    if (target < 0) {
      place(i)
      kept.push(i)
      continue
    }
    // Join, recentre, and fold in whatever the recentred group now touches.
    merged = true
    let other = i
    while (other >= 0) {
      lift(target)
      const a = present(nodes[target])
      const b = present(nodes[other])
      const [lead, rest] = a.rank <= b.rank ? [a, b] : [b, a]
      const group: Node = { members: lead.members.concat(rest.members), sx: a.sx + b.sx, sy: a.sy + b.sy, rank: lead.rank, notes: a.notes + b.notes }
      nodes[target] = group
      if (other !== i) nodes[other] = null
      xs[target] = (group.sx / group.members.length) * size
      ys[target] = (group.sy / group.members.length) * size
      const { w, h } = footprint(group.notes, true)
      ws[target] = w
      hs[target] = h
      place(target)
      other = nearestTouching(xs[target], ys[target], w, h, target)
      if (other >= 0) lift(other)
    }
  }
  if (!merged) return entries
  return kept.flatMap((i) => nodes[i] ?? []).sort((a, b) => a.rank - b.rank)
}

/**
 * The groups at every zoom level, built from the map's deepest zoom out, in
 * slices (`warm`); `get` builds what is missing at once.
 */
export class PinLevels {
  private nodes: Node[][] = []
  private groups = new Map<number, PinGroup[]>()
  private readonly ranks = new Map<string, number>()
  private readonly alone: Node[]

  constructor(pins: readonly MapPin[]) {
    const sorted = [...pins].sort(byRank)
    this.alone = sorted.map((p, rank): Node => {
      this.ranks.set(p.id, rank)
      const [sx, sy] = unitPx(p.lon, p.lat)
      return { members: [p], sx, sy, rank, notes: p.notes }
    })
  }

  /** The markers at a level (`levelFor`), building the levels above it first. */
  get(level: number): PinGroup[] {
    let groups = this.groups.get(level)
    if (groups === undefined) {
      while (this.nodes.length <= level) this.next()
      groups = present(this.nodes[level]).map(({ members, sx, sy, notes }): PinGroup => {
        const only = members[0]
        const [lng, lat] = only !== undefined && members.length === 1 ? [only.lon, only.lat] : unitLngLat(sx / members.length, sy / members.length)
        return { members, lng, lat, notes }
      })
      this.groups.set(level, groups)
    }
    return groups
  }

  /**
   * The zoom from which the group `lead` leads at `level` shows split,
   * zooming in; null when it never splits, even at the map's deepest zoom:
   * places that share one point.
   */
  splitZoom(level: number, lead: string): number | null {
    const rank = this.ranks.get(lead)
    if (rank === undefined) return null
    const count = this.find(level, rank)?.members.length ?? 0
    for (let l = level - 1; l >= 0; l--) {
      while (this.nodes.length <= l) this.next()
      if ((this.find(l, rank)?.members.length ?? 0) < count) return levelZoom(l)
    }
    return null
  }

  /** The group a place leads at a level: a level's groups are sorted by their lead's rank. */
  private find(level: number, rank: number): Node | undefined {
    const list = this.nodes[level]
    if (list === undefined) return undefined
    let lo = 0
    let hi = list.length - 1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      const probe = list[mid]
      if (probe === undefined) break
      if (probe.rank === rank) return probe
      if (probe.rank < rank) lo = mid + 1
      else hi = mid - 1
    }
    return undefined
  }

  /** Whether a level's groups are built. */
  has(level: number): boolean {
    return level < this.nodes.length
  }

  /** Builds further levels for up to `budgetMs`; true once every level is built. */
  warm(budgetMs: number): boolean {
    const end = performance.now() + budgetMs
    while (this.nodes.length <= LAST && performance.now() < end) this.next()
    return this.nodes.length > LAST
  }

  private next(): void {
    const level = this.nodes.length
    this.nodes.push(mergeLevel(level === 0 ? this.alone : present(this.nodes[level - 1]), levelZoom(level)))
  }
}

/** A group without one place (the selected one, which keeps a pin of its own): recentred; null when none is left. */
export function withoutPlace(group: PinGroup, id: string): PinGroup | null {
  if (!group.members.some((p) => p.id === id)) return group
  const members = group.members.filter((p) => p.id !== id)
  if (members.length === 0) return null
  const notes = members.reduce((sum, p) => sum + p.notes, 0)
  const [only] = members
  if (only !== undefined && members.length === 1) return { members, lng: only.lon, lat: only.lat, notes }
  let sx = 0
  let sy = 0
  for (const p of members) {
    const [x, y] = unitPx(p.lon, p.lat)
    sx += x
    sy += y
  }
  const [lng, lat] = unitLngLat(sx / members.length, sy / members.length)
  return { members, lng, lat, notes }
}

/** Time given to building levels per slice, in ms: short enough that the map keeps its frames. */
const SLICE_MS = 4

/** Builds the levels in short slices, each a task of its own; `onSlice` after each. Returns a function that stops it. */
export function warmLevels(levels: PinLevels, onSlice?: () => void): () => void {
  let timer = 0
  const slice = () => {
    const done = levels.warm(SLICE_MS)
    onSlice?.()
    if (!done) timer = window.setTimeout(slice, 0)
  }
  timer = window.setTimeout(slice, 0)
  return () => {
    window.clearTimeout(timer)
  }
}

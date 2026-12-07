import { afterEach, describe, expect, it, vi } from 'vitest'
import { present, type MapPin } from '@aleph/shared'
import { FOOTPRINT, PinLevels, TOP_ZOOM, ZOOM_STEP, footprint, levelFor, levelZoom, warmLevels, withoutPlace } from './clusters.js'

/**
 * Where MapLibre draws a point at a zoom, in world px: Web Mercator on tiles of 512 px. Written here apart from the
 * module's own projection, so a projection broken in the module moves the groups and leaves the markers' places as
 * the map draws them (RB8, docs/test-audit.md).
 */
function worldPx(lng: number, lat: number, zoom: number): [number, number] {
  const size = 512 * 2 ** zoom
  const phi = (lat * Math.PI) / 180
  return [((lng + 180) / 360) * size, ((1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2) * size]
}

/** A small random number generator, so a failing seed runs again. */
function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** Places around Porto and Lisboa, some sharing one point, with counts from none to thousands. */
function places(seed: number, n: number): MapPin[] {
  const r = random(seed)
  const out: MapPin[] = []
  for (let i = 0; i < n; i++) {
    const city = r() < 0.5 ? { lat: 41.15, lon: -8.61 } : { lat: 38.72, lon: -9.14 }
    const same = i > 0 && r() < 0.05 ? present(out[Math.floor(r() * out.length)]) : null
    const notes = r() < 0.2 ? 0 : Math.floor(r() ** 4 * 5000)
    out.push({
      id: `p${String(i).padStart(4, '0')}`,
      name: `place ${i}`,
      lat: same?.lat ?? city.lat + (r() - 0.5) * 0.4,
      lon: same?.lon ?? city.lon + (r() - 0.5) * 0.4,
      radius: 150,
      made: notes,
      named: 0,
      notes,
      within: null,
    })
  }
  return out
}

describe('the pins grouped by zoom', () => {
  it('keeps a level within a quarter step of it, and errs towards grouping', () => {
    const at = levelFor(12.5)
    expect(levelZoom(at)).toBeLessThanOrEqual(12.5)
    expect(levelFor(12.5 + ZOOM_STEP / 8, at)).toBe(at)
    expect(levelFor(levelZoom(at) - ZOOM_STEP / 8, at)).toBe(at)
    expect(levelFor(levelZoom(at) - ZOOM_STEP / 2, at)).not.toBe(at)
    expect(levelFor(TOP_ZOOM + 1)).toBe(0)
  })

  for (const seed of [1, 2, 3]) {
    it(`never lets two markers touch, sums each group's notes, and only splits zooming in (seed ${seed})`, () => {
      const pins = places(seed, 400)
      const levels = new PinLevels(pins)
      let finer: Map<string, string> | null = null
      for (let level = 0; level <= TOP_ZOOM / ZOOM_STEP; level += 4) {
        const zoom = levelZoom(level)
        const groups = levels.get(level)
        // Every place in one group, each group's number its members' sum.
        expect(groups.flatMap((g) => g.members.map((m) => m.id)).sort()).toEqual(pins.map((p) => p.id).sort())
        for (const g of groups) expect(g.notes).toBe(g.members.reduce((s, m) => s + m.notes, 0))
        // No two markers touch at this zoom, but places sharing a point.
        const boxes = groups.map((g) => ({ g, at: worldPx(g.lng, g.lat, zoom), size: footprint(g.notes, g.members.length > 1) }))
        // The pairs that touch, collected and checked once a level. An `expect` for each pair took 3.2 to 3.5 s a seed
        // on the Mac and about 7 s in the cloud, past vitest's 5 s (MD3, docs/test-audit.md).
        const touching: string[] = []
        for (let a = 0; a < boxes.length; a++) {
          for (let b = a + 1; b < boxes.length; b++) {
            const p = present(boxes[a])
            const q = present(boxes[b])
            const apart = Math.abs(p.at[0] - q.at[0]) >= (p.size.w + q.size.w) / 2 + FOOTPRINT.gap - 1e-6 || Math.abs(p.at[1] - q.at[1]) >= (p.size.h + q.size.h) / 2 + FOOTPRINT.gap - 1e-6
            if (!apart) touching.push(`level ${level}: ${present(p.g.members[0]).id} and ${present(q.g.members[0]).id}`)
          }
        }
        expect(touching).toEqual([])
        // Each finer level's group sits inside one group of this level: zooming out only joins.
        const owner = new Map(groups.flatMap((g) => g.members.map((m) => [m.id, present(g.members[0]).id] as const)))
        if (finer !== null) {
          const byFiner = new Map<string, Set<string>>()
          for (const [id, lead] of finer) {
            const set = byFiner.get(lead) ?? new Set<string>()
            set.add(present(owner.get(id)))
            byFiner.set(lead, set)
          }
          for (const set of byFiner.values()) expect(set.size).toBe(1)
        }
        finer = owner
      }
    })
  }

  it('names where a group splits, and never for places that share one point', () => {
    const at = { lat: 41.1652, lon: -8.6106 }
    const pin = (id: string, lat: number, lon: number, notes: number): MapPin => ({ id, name: id, lat, lon, radius: 150, made: notes, named: 0, notes, within: null })
    const pins = [pin('casa', at.lat, at.lon, 7), pin('kitchen', at.lat, at.lon, 2), pin('porto', 41.15, -8.61, 1)]
    const levels = new PinLevels(pins)
    // 1.7 km apart: 29 px at zoom 10, just short of the 30 px at which pins touch; 58 px at zoom 11; 7 px at zoom 8.
    const out = levelFor(8)
    const group = present(levels.get(out).find((g) => g.members.length === 3))
    expect(group.notes).toBe(10)
    const split = present(levels.splitZoom(out, 'casa'))
    expect(split).toBeGreaterThan(10)
    expect(split).toBeLessThanOrEqual(11)
    // At the split, Porto stands apart and the two sharing Casa's point stay together, for ever.
    const there = levels.get(levelFor(split))
    expect(present(there.find((g) => g.members.some((m) => m.id === 'porto'))).members).toHaveLength(1)
    expect(levels.splitZoom(levelFor(split), 'casa')).toBeNull()
  })

  it('keeps the selected place out of its group', () => {
    const pins = places(4, 50)
    const levels = new PinLevels(pins)
    const group = present(levels.get(levelFor(3)).find((g) => g.members.length > 2))
    const lead = present(group.members[0])
    const rest = present(withoutPlace(group, lead.id))
    expect(rest.members.map((m) => m.id)).not.toContain(lead.id)
    expect(rest.notes).toBe(group.notes - lead.notes)
  })
})

describe('building the levels in slices', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('builds no further level with no time given, and every level with plenty', () => {
    const levels = new PinLevels(places(5, 30))
    expect(levels.warm(0)).toBe(false)
    expect(levels.has(0)).toBe(false)
    expect(levels.warm(60_000)).toBe(true)
    expect(levels.has(levelFor(TOP_ZOOM))).toBe(true)
    expect(levels.has(levelFor(0))).toBe(true)
  })

  it('runs a slice per task, tells each, and stops once every level is built', () => {
    vi.useFakeTimers()
    const levels = new PinLevels(places(6, 10))
    const warm = vi.spyOn(levels, 'warm').mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValue(true)
    const onSlice = vi.fn()
    warmLevels(levels, onSlice)
    expect(warm).not.toHaveBeenCalled()
    vi.advanceTimersByTime(0)
    expect(warm).toHaveBeenCalledTimes(1)
    expect(warm).toHaveBeenCalledWith(4)
    expect(onSlice).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(onSlice).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1)
    expect(onSlice).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(1000)
    expect(warm).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops between slices when asked', () => {
    vi.useFakeTimers()
    const levels = new PinLevels(places(7, 10))
    const warm = vi.spyOn(levels, 'warm').mockReturnValue(false)
    const stop = warmLevels(levels)
    vi.advanceTimersByTime(0)
    expect(warm).toHaveBeenCalledTimes(1)
    stop()
    vi.advanceTimersByTime(1000)
    expect(warm).toHaveBeenCalledTimes(1)
  })
})


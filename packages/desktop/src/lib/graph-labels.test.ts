import { describe, expect, it } from 'vitest'
import {
  GRAPH_ZOOM_MAX,
  LABEL_MAX_PX,
  LABEL_MIN_ZOOM,
  LABEL_MIN_PX,
  labelOpacity,
  LABEL_MAX_LINES,
  LABEL_MAX_WIDTH_PX,
  labelReach,
  labelScreenPx,
  labelNeeds,
  labelZooms,
  nodeScreenScale,
  wrapLabel,
  type LabelSite,
} from './graph-labels.js'
import { present } from '@aleph/shared'

// Every character 6px wide, the ellipsis included.
const measure = (s: string) => s.length * 6

describe('nodeScreenScale', () => {
  it('rides the camera zoomed out', () => {
    expect(nodeScreenScale(0.2)).toBeCloseTo(0.2, 2)
    expect(nodeScreenScale(0.4)).toBeCloseTo(0.4, 1)
  })

  it('grows far slower than the camera zoomed in', () => {
    expect(nodeScreenScale(4)).toBeLessThan(1.5)
    expect(nodeScreenScale(GRAPH_ZOOM_MAX)).toBeLessThan(2)
  })

  it('never shrinks as the camera zooms in', () => {
    let last = 0
    for (let k = 0.2; k <= GRAPH_ZOOM_MAX; k *= 1.1) {
      const s = nodeScreenScale(k)
      expect(s).toBeGreaterThan(last)
      last = s
    }
  })
})

describe('labelScreenPx', () => {
  it('stays between 11px and 14px', () => {
    expect(labelScreenPx(0.2)).toBe(LABEL_MIN_PX)
    expect(labelScreenPx(1)).toBe(LABEL_MIN_PX)
    expect(labelScreenPx(3)).toBeCloseTo(LABEL_MAX_PX)
    expect(labelScreenPx(GRAPH_ZOOM_MAX)).toBe(LABEL_MAX_PX)
  })
})

describe('labelOpacity', () => {
  it('shows nothing before the label has room, and all of it a fifth further in', () => {
    expect(labelOpacity(1, 2)).toBe(0)
    expect(labelOpacity(2, 2)).toBe(0)
    expect(labelOpacity(2.2, 2)).toBeCloseTo(0.5)
    expect(labelOpacity(2.4, 2)).toBe(1)
  })

  it('shows no label zoomed out, room or not', () => {
    expect(labelOpacity(0.2, 0)).toBe(0)
    expect(labelOpacity(LABEL_MIN_ZOOM, 0)).toBe(0)
    expect(labelOpacity(LABEL_MIN_ZOOM * 1.2, 0)).toBe(1)
  })

  it('takes a tunable floor', () => {
    expect(labelOpacity(1.5, 0, 1.5)).toBe(0)
    expect(labelOpacity(1.8, 0, 1.5)).toBe(1)
    expect(labelOpacity(0.3, 0, 0.25)).toBe(1)
  })

  it('never shows a label with no room', () => {
    expect(labelOpacity(16, Infinity)).toBe(0)
  })
})

describe('wrapLabel', () => {
  it('keeps a short label on one line', () => {
    expect(wrapLabel('Friday, 25 September', measure, 150)).toEqual(['Friday, 25 September'])
  })

  it('breaks between words', () => {
    expect(wrapLabel('aaaa bbbb cccc', measure, 60)).toEqual(['aaaa bbbb', 'cccc'])
  })

  it('cuts the last line with an ellipsis', () => {
    expect(wrapLabel('aaaa bbbb cccc dddd eeee', measure, 60)).toEqual(['aaaa bbbb', 'cccc dddd…'])
  })

  it('breaks a word too long for a line', () => {
    expect(wrapLabel('abcdefghijklmnop', measure, 60)).toEqual(['abcdefghij', 'klmnop'])
  })
})

const site = (x: number, y: number, over: Partial<LabelSite> = {}): LabelSite => ({
  x,
  y,
  r: 6,
  width: 60,
  lines: 1,
  ...over,
})

describe('labelZooms', () => {
  it('gives a lone node room at every zoom', () => {
    expect(Array.from(labelZooms([site(0, 0)]))).toEqual([0])
  })

  it('shows the more important of two side-by-side labels first', () => {
    const [first, second] = labelZooms([site(0, 0), site(40, 0)])
    expect(first).toBeLessThan(present(second))
    // The second waits until the two labels clear: 60px wide each at 12px,
    // so over 40 world units they need a zoom past 1.5.
    expect(second).toBeGreaterThan(1.5)
  })

  it('shows a label once it clears the node below it, and that node’s once it clears the label above', () => {
    const [top, below] = labelZooms([site(0, 0), site(0, 15)])
    expect(top).toBeGreaterThan(0)
    expect(top).toBeLessThan(4)
    expect(below).toBeGreaterThan(0)
    expect(below).toBeLessThan(4)
  })

  it('never shows a label buried under another node', () => {
    const [, buried] = labelZooms([site(0, 0), site(0, 0)])
    expect(buried).toBe(Infinity)
  })

  it('leaves far-apart labels alone', () => {
    expect(Array.from(labelZooms([site(0, 0), site(5000, 0), site(0, 5000)]))).toEqual([0, 0, 0])
  })

  it('has every visible label clear the others at its zoom', () => {
    // A dense cluster; at each zoom, no two visible labels overlap.
    const sites: LabelSite[] = []
    for (let i = 0; i < 60; i++) {
      sites.push(site((i * 37) % 200, (i * 53) % 170, { width: 30 + (i % 5) * 20 }))
    }
    const zooms = labelZooms(sites)
    for (const k of [LABEL_MIN_ZOOM, 1, 2, 4, 8, 16]) {
      const s = nodeScreenScale(k)
      const px = labelScreenPx(k)
      const boxes = sites
        .map((p, i) => ({ p, z: present(zooms[i]) }))
        .filter(({ z }) => z <= k)
        .map(({ p }) => {
          const w = (p.width * px) / 12
          const top = p.y * k + p.r * s + 0.25 * px
          return { x0: p.x * k - w / 2, x1: p.x * k + w / 2, y0: top, y1: top + 1.2 * px }
        })
      for (let a = 0; a < boxes.length; a++) {
        for (let b = a + 1; b < boxes.length; b++) {
          const A = present(boxes[a])
          const B = present(boxes[b])
          const overlap = A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1
          expect(overlap).toBe(false)
        }
      }
    }
  })

  it('placed from the floor, waits for a bigger node beside it that only reaches its label further in', () => {
    // Room can come, go and come again: at 0.2 the label sits clear below
    // the big node beside it, which grows faster than the label's gap and
    // reaches it from about 0.43 to 0.72. Placed from 0.2 the label read 0
    // and showed over that node from the floor on.
    const label = site(0, 0, { r: 4.9, width: 47.4 })
    const big = site(46.1, -1.8, { r: 10.9, width: 135 })
    expect(labelZooms([label, big])[0]).toBe(0)
    expect(labelZooms([label, big], LABEL_MIN_ZOOM)[0]).toBeGreaterThan(0.72)
  })

  it('placed from a floor, never shows a label sooner than placed from the widest zoom out', () => {
    // Your report, 2026-11-09: right after Reset layout every node sits
    // close to every other, and a placement that read the room down to 0.2
    // held the window a third of a second. Below the floor no label shows,
    // so the placement starts there: a label shows where it did, or later
    // where a node reaches it only above the widest zoom out.
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let run = 0; run < 20; run++) {
      const spread = 50 + run * 40
      const sites: LabelSite[] = []
      for (let i = 0; i < 120; i++) {
        sites.push(site(random() * spread, random() * spread, { r: 2 + random() * 10, width: 20 + random() * 130, lines: random() < 0.3 ? 2 : 1 }))
      }
      const whole = labelZooms(sites)
      for (const floor of [0.2, 0.35, LABEL_MIN_ZOOM, 1, 2.5]) {
        const fromFloor = labelZooms(sites, floor)
        for (let i = 0; i < sites.length; i++) {
          expect(Math.max(present(fromFloor[i]), floor)).toBeGreaterThanOrEqual(Math.max(present(whole[i]), floor))
        }
      }
    }
  })

  // Random layouts, from every node close to every other to far apart.
  function layouts(runs: number, count: number): LabelSite[][] {
    let seed = 11
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const out: LabelSite[][] = []
    for (let run = 0; run < runs; run++) {
      const spread = 30 * Math.pow(1.5, run)
      const sites: LabelSite[] = []
      for (let i = 0; i < count; i++) {
        sites.push(site(random() * spread, random() * spread, { r: 2 + random() * 10, width: 10 + random() * 140, lines: random() < 0.3 ? 2 : 1 }))
      }
      out.push(sites)
    }
    return out
  }

  it("reads each site's zoom as its most against each other site alone", () => {
    for (const sites of layouts(12, 90)) {
      for (const floor of [0.2, LABEL_MIN_ZOOM, 1.5]) {
        const zooms = labelZooms(sites, floor)
        for (let i = 0; i < sites.length; i++) {
          let most = 0
          for (let j = 0; j < sites.length; j++) {
            if (j === i) continue
            const pair = j < i ? [present(sites[j]), present(sites[i])] : [present(sites[i]), present(sites[j])]
            most = Math.max(most, present(labelZooms(pair, floor)[j < i ? 1 : 0]))
          }
          expect(zooms[i]).toBe(most)
        }
      }
    }
  })

  it('never has a label clash with a site past the reach', () => {
    // Read on screen, at zooms from the floor to the widest in: past the
    // reach across or down, a's label meets neither b's node nor its label.
    let seed = 5
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let run = 0; run < 400; run++) {
      const floor = present([0.2, LABEL_MIN_ZOOM, 1.5][run % 3])
      const a = site(0, 0, { r: 2 + random() * 10, width: 10 + random() * (LABEL_MAX_WIDTH_PX - 10), lines: random() < 0.5 ? 2 : 1 })
      const rb = 2 + random() * 10
      const reach = labelReach(floor, Math.max(a.r, rb))
      const across = random() < 0.5
      const b = site(
        across ? (random() < 0.5 ? -1 : 1) * reach.x * (1.0001 + random()) : (random() - 0.5) * 4 * reach.x,
        across ? (random() - 0.5) * 4 * reach.y : (random() < 0.5 ? -1 : 1) * reach.y * (1.0001 + random()),
        { r: rb, width: 10 + random() * (LABEL_MAX_WIDTH_PX - 10), lines: random() < 0.5 ? 2 : 1 },
      )
      for (let k = floor; k <= GRAPH_ZOOM_MAX; k *= 1.02) {
        const s = nodeScreenScale(k)
        const px = labelScreenPx(k)
        const box = (p: LabelSite) => {
          const w = (p.width * px) / 12
          const top = p.y * k + p.r * s + 0.25 * px
          return { x0: p.x * k - w / 2 - 4, x1: p.x * k + w / 2 + 4, y0: top - 1, y1: top + p.lines * 1.2 * px + 1 }
        }
        const A = box(a)
        const B = box(b)
        const R = b.r * s
        const node = { x0: b.x * k - R, x1: b.x * k + R, y0: b.y * k - R, y1: b.y * k + R }
        for (const C of [B, node]) expect(A.x0 < C.x1 && C.x0 < A.x1 && A.y0 < C.y1 && C.y0 < A.y1).toBe(false)
      }
    }
  })

  it("reads a target's zoom from the sites within its reach, as from every site", () => {
    // The Graph's region: the nodes on screen, and the sites around them.
    let seed = 3
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (const sites of layouts(14, 160)) {
      const floor = LABEL_MIN_ZOOM
      const whole = labelZooms(sites, floor)
      const xs = sites.map(p => p.x)
      const spread = Math.max(...xs) - Math.min(...xs)
      const maxR = Math.max(...sites.map(p => p.r))
      const reach = labelReach(floor, maxR, LABEL_MAX_WIDTH_PX, LABEL_MAX_LINES)
      for (let trial = 0; trial < 5; trial++) {
        const x0 = random() * spread
        const y0 = random() * spread
        const x1 = x0 + random() * spread * 0.5
        const y1 = y0 + random() * spread * 0.5
        const inBox = (p: LabelSite, mx: number, my: number) => p.x >= x0 - mx && p.x <= x1 + mx && p.y >= y0 - my && p.y <= y1 + my
        const region = sites.map((p, i) => i).filter(i => inBox(present(sites[i]), reach.x, reach.y))
        const targets = new Uint8Array(region.length)
        region.forEach((i, ri) => { targets[ri] = inBox(present(sites[i]), 0, 0) ? 1 : 0 })
        const zooms = labelZooms(region.map(i => present(sites[i])), floor, targets)
        region.forEach((i, ri) => {
          expect(zooms[ri]).toBe(targets[ri] ? whole[i] : Infinity)
        })
      }
    }
  })

  it('places every label that can show by a zoom where every label read places it, reading only what it needs', () => {
    // EA14d, part 3: the Graph reads labels by slot as a placement needs
    // them, each unread one placed at its widest meanwhile.
    let seed = 17
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const widest = (p: LabelSite): LabelSite => ({ ...p, width: LABEL_MAX_WIDTH_PX, lines: LABEL_MAX_LINES })
    let asked = 0
    let total = 0
    for (const sites of layouts(14, 160)) {
      for (const floor of [0.2, LABEL_MIN_ZOOM, 1.5]) {
        const whole = labelZooms(sites, floor)
        for (const zoom of [floor, 1, 2.5, 6, GRAPH_ZOOM_MAX]) {
          // Some labels read already, the rest not.
          const share = random()
          const known = Uint8Array.from(sites, () => (random() < share ? 1 : 0))
          const before = sites.map((p, i) => (known[i] ? p : widest(p)))
          // Unread labels never let one show sooner than it would.
          const unread = labelZooms(before, floor)
          sites.forEach((_, i) => expect(unread[i]).toBeGreaterThanOrEqual(present(whole[i])))
          const needs = labelNeeds(before, known, floor, undefined, zoom)
          for (const i of needs) expect(known[i]).toBe(0)
          asked += needs.length
          total += sites.length
          for (const i of needs) known[i] = 1
          const after = sites.map((p, i) => (known[i] ? p : widest(p)))
          const placed = labelZooms(after, floor)
          sites.forEach((_, i) => {
            expect(placed[i]).toBeGreaterThanOrEqual(present(whole[i]))
            const canShow = Math.max(present(whole[i]), floor) <= zoom
            expect(canShow ? known[i] : 1, `site ${i} can show by ${zoom}`).toBe(1)
            expect(canShow ? placed[i] : whole[i]).toBe(whole[i])
          })
        }
      }
    }
    // Zoomed out on a crowded layout few labels can show, and few are read.
    expect(asked).toBeLessThan(total)
  })

  it('reads none for targets whose labels are all read', () => {
    const sites = present(layouts(1, 50)[0])
    expect(labelNeeds(sites, new Uint8Array(sites.length).fill(1), LABEL_MIN_ZOOM, undefined, GRAPH_ZOOM_MAX)).toEqual([])
  })
})

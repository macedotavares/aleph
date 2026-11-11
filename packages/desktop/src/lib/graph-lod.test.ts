import { describe, expect, it } from 'vitest'
import {
  clippedLength,
  DEFAULT_PX,
  LEAST_PX,
  LinkBudget,
  linkFade,
  lodSample,
  MEASURES,
  screenLoad,
  TARGET_MS,
  type ScreenLoad,
} from './graph-lod.js'
import { createScene } from './graph-scene.js'

const VIEW = { width: 100, height: 100, dpr: 2 }
const CAMERA = { k: 1, x: 0, y: 0 }

describe('clippedLength', () => {
  it('measures the part of a segment inside the window, or -1 when none is', () => {
    expect(clippedLength(10, 10, 40, 50, 200, 200)).toBeCloseTo(50)
    expect(clippedLength(-100, 50, 300, 50, 200, 200)).toBeCloseTo(200)
    expect(clippedLength(-10, -10, -5, 300, 200, 200)).toBe(-1)
    expect(clippedLength(100, -50, 100, 50, 200, 200)).toBeCloseTo(50)
  })
})

describe('lodSample', () => {
  it('takes every edge and node below its size', () => {
    const s = lodSample(5, 3, 8)
    expect([...s.edges]).toEqual([0, 1, 2, 3, 4])
    expect([...s.nodes]).toEqual([0, 1, 2])
    expect(s.edgeScale).toBe(1)
  })

  it('spreads a fixed pick across a larger set, the same each time', () => {
    const a = lodSample(100_000, 50_000, 1000)
    const b = lodSample(100_000, 50_000, 1000)
    expect([...a.edges]).toEqual([...b.edges])
    expect(a.edges.length).toBe(1000)
    expect(a.edgeScale).toBe(100)
    expect(a.nodeScale).toBe(50)
    for (let i = 0; i < 1000; i++) {
      expect(a.edges[i]).toBeGreaterThanOrEqual(i * 100)
      expect(a.edges[i]).toBeLessThan((i + 1) * 100)
    }
  })
})

describe('screenLoad', () => {
  it('counts the shown nodes on screen and what the shown links inside it cover', () => {
    const s = createScene(4, 3, 0.6)
    s.x.set([10, 50, 90, 500])
    s.y.set([10, 10, 10, 10])
    s.source.set([0, 1, 0])
    s.target.set([1, 2, 3])
    s.hidden[2] = 1
    s.edgeHidden[1] = 1
    const load = screenLoad(s, lodSample(3, 4), CAMERA, VIEW, 1)
    expect(load.nodes).toBe(2)
    // Edge 0: 80 device px across, all inside. Edge 2: 980 long, 180 inside.
    expect(load.fill).toBeCloseTo((80 + 2) * 3 + (180 + 2) * 3)
  })
})

/** A load of links of the given device-pixel lengths, each covering its length at width 1. */
function loadOf(lengths: number[]): ScreenLoad {
  const s = createScene(lengths.length * 2, lengths.length, 0.6)
  lengths.forEach((len, e) => {
    s.x[2 * e] = 0
    s.y[2 * e] = e * 0.01
    s.x[2 * e + 1] = len / VIEW.dpr
    s.y[2 * e + 1] = e * 0.01
    s.source[e] = 2 * e
    s.target[e] = 2 * e + 1
  })
  return screenLoad(s, lodSample(s.edgeCount, s.count), CAMERA, { width: 100_000, height: 100, dpr: VIEW.dpr }, 1)
}

describe('linkFade', () => {
  const lengths = Array.from({ length: 400 }, (_, i) => 2 + i * 3)
  const load = loadOf(lengths)

  it('fades nothing while every link fits', () => {
    expect(linkFade(load, load.fill).end).toBe(0)
    expect(linkFade(load, load.fill * 2).end).toBe(0)
  })

  it('takes the longest first, so what draws fits the budget', () => {
    const fade = linkFade(load, load.fill / 2)
    let drawn = 0
    for (const len of lengths) if (len < fade.end) drawn += (len + 2) * 3
    // Within a bucket's share of the whole: the end is read inside one.
    expect(drawn).toBeLessThanOrEqual(load.fill / 2 + load.fill * 0.1)
    expect(drawn).toBeGreaterThanOrEqual(load.fill / 2 - load.fill * 0.1)
    expect(fade.start).toBeLessThan(fade.end)
  })

  it('moves smoothly: a budget a hair under what the links cover fades a hair', () => {
    const fade = linkFade(load, load.fill * 0.999)
    const longest = Math.max(...lengths)
    expect(fade.end).toBeGreaterThan(longest * 0.95)
    expect(fade.start).toBeGreaterThan(fade.end * 0.99)
    let last = Infinity
    for (let b = 0.99; b > 0.05; b -= 0.01) {
      const end = linkFade(load, load.fill * b).end
      expect(end).toBeLessThanOrEqual(last)
      expect(last === Infinity || last / end < 1.25).toBe(true)
      last = end
    }
  })
})

describe('LinkBudget', () => {
  it('holds its default until the GPU has measured', () => {
    const b = new LinkBudget()
    expect(b.px).toBe(DEFAULT_PX)
    expect(b.measuring).toBe(true)
    b.measured(0, 1000)
    expect(b.px).toBe(DEFAULT_PX)
  })

  it('buys TARGET_MS of the cheapest measure, within its bounds', () => {
    const b = new LinkBudget()
    b.measured(4, 8_000_000)
    expect(b.px).toBeCloseTo((TARGET_MS / 4) * 8_000_000)
    b.measured(2, 8_000_000)
    b.measured(8, 8_000_000)
    expect(b.px).toBeCloseTo((TARGET_MS / 2) * 8_000_000)
    for (let i = 0; i < MEASURES; i++) b.measured(1000, 1)
    expect(b.measuring).toBe(false)
    const slow = new LinkBudget()
    slow.measured(1000, 1000)
    expect(slow.px).toBe(LEAST_PX)
  })
})

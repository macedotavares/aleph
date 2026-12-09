import { describe, expect, it } from 'vitest'
import { spanByDistance, windowIndexes } from './row-window.js'
import { RowPins } from './row-pins.js'

describe('windowIndexes', () => {
  it('is the range alone with nothing pinned', () => {
    expect(windowIndexes([3, 4, 5], [], 10)).toEqual([3, 4, 5])
  })

  it('adds the pinned entries outside the range, in order, each once', () => {
    expect(windowIndexes([3, 4, 5], [9, 0, 4, 9], 10)).toEqual([0, 3, 4, 5, 9])
  })

  it('drops a pinned index past the list, or before it', () => {
    expect(windowIndexes([0, 1], [10, -1, 1], 10)).toEqual([0, 1])
  })

  it('renders the pinned entries of an empty range', () => {
    expect(windowIndexes([], [7], 10)).toEqual([7])
  })
})

describe('RowPins', () => {
  it('holds the union of its owners, one object until it changes', () => {
    const pins = new RowPins()
    let told = 0
    pins.subscribe(() => told++)
    const none = pins.keys()
    pins.set('focus', ['a'])
    pins.set('drag', ['b', 'c'])
    expect([...pins.keys()].sort()).toEqual(['a', 'b', 'c'])
    expect(told).toBe(2)
    expect(pins.keys()).not.toBe(none)
    // The same union again tells nobody and keeps the object.
    const before = pins.keys()
    pins.set('focus', ['a'])
    expect(pins.keys()).toBe(before)
    expect(told).toBe(2)
    pins.clear('drag')
    expect([...pins.keys()]).toEqual(['a'])
    expect(told).toBe(3)
    // An owner with no keys is gone; clearing it again says nothing.
    pins.set('focus', [])
    expect(pins.keys().size).toBe(0)
    pins.clear('focus')
    expect(told).toBe(4)
  })
})

describe('spanByDistance', () => {
  const sizes = (list: number[]) => (i: number) => list[i] ?? 0

  it('mounts several small entries past each edge, and one tall one', () => {
    const small = sizes(new Array<number>(20).fill(100))
    expect(spanByDistance({ lo: 10, hi: 11 }, 20, small, 300, 0, null)).toEqual({ lo: 7, hi: 14 })
    const tall = sizes(new Array<number>(20).fill(4000))
    expect(spanByDistance({ lo: 10, hi: 10 }, 20, tall, 300, 0, null)).toEqual({ lo: 9, hi: 11 })
  })

  it('stops at the list’s ends', () => {
    expect(spanByDistance({ lo: 0, hi: 1 }, 3, sizes([100, 100, 100]), 1000, 0, null)).toEqual({ lo: 0, hi: 2 })
    expect(spanByDistance({ lo: 0, hi: 0 }, 0, sizes([]), 1000, 0, null)).toEqual({ lo: 0, hi: -1 })
  })

  it('keeps what was mounted until the gap to the view passes `keep`', () => {
    const s = sizes(new Array<number>(30).fill(100))
    // Scrolled down from 0–8: entries above stay while their gap is within 500 px.
    expect(spanByDistance({ lo: 12, hi: 13 }, 30, s, 100, 500, { lo: 0, hi: 8 })).toEqual({ lo: 6, hi: 14 })
    // Within reach still, nothing goes.
    expect(spanByDistance({ lo: 4, hi: 5 }, 30, s, 100, 500, { lo: 0, hi: 8 })).toEqual({ lo: 0, hi: 8 })
    // Past a tall entry, the ones beyond it go at once.
    const t = sizes([100, 100, 5000, 100, 100])
    expect(spanByDistance({ lo: 3, hi: 3 }, 5, t, 50, 1000, { lo: 0, hi: 4 })).toEqual({ lo: 2, hi: 4 })
  })
})

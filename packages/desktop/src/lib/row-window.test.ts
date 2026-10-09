import { describe, expect, it } from 'vitest'
import { windowIndexes } from './row-window.js'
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

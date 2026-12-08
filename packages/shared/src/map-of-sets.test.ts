import { describe, expect, it } from 'vitest'
import { addToSet } from './map-of-sets.js'

describe('addToSet', () => {
  it('makes the set for a new key and adds to it after', () => {
    const map = new Map<string, Set<string>>()
    addToSet(map, 'a.org', 'x')
    addToSet(map, 'a.org', 'y')
    addToSet(map, 'a.org', 'x')
    addToSet(map, 'b.org', 'z')
    expect([...map.entries()].map(([k, v]) => [k, [...v]])).toEqual([
      ['a.org', ['x', 'y']],
      ['b.org', ['z']],
    ])
  })
})

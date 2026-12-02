// What the Graph's window saves of the places it moved (E84 and its
// follow-up): a drag's own places, a run's layout, and a settle's by who
// placed them, an open's naming no one.

import { describe, expect, it } from 'vitest'
import { movementSavedAs, placesSaved } from './graph-saves.js'

/** A scene of `n` nodes, slot 10 + i, at (i, 0 - i): no -0 at 0. */
function scene(n: number) {
  const at = Array.from({ length: n }, (_, i) => i)
  return { seq: 4, slots: at.map((i) => 10 + i), x: at, y: at.map((i) => 0 - i) }
}

describe('the places a movement saves', () => {
  it('a drag’s are each its node’s own, a run’s its layout', () => {
    expect(placesSaved(scene(3), [0, 2], 'own', 100)).toEqual([{ seq: 4, slots: [10, 12], x: [0, 2], y: [0, -2] }])
    expect(placesSaved(scene(3), [1], movementSavedAs(true, new Set([1])), 100)).toEqual([{ seq: 4, slots: [11], x: [1], y: [-1], whole: true }])
  })

  it('a drop’s settle names the nodes a person placed, by slot, in each batch', () => {
    const saves = placesSaved(scene(5), [0, 1, 2, 3, 4], movementSavedAs(false, new Set([1, 4])), 2)
    expect(saves.map((save) => [save.slots, save.hand, save.whole])).toEqual([
      [[10, 11], [11], undefined],
      [[12, 13], [], undefined],
      [[14], [14], undefined],
    ])
  })

  it('an open’s settle names no one: every new node it places is a settle’s, none by hand', () => {
    const nodes = Array.from({ length: 2000 }, (_, i) => i)
    const saves = placesSaved(scene(2000), nodes, movementSavedAs(false, null), 20_000)
    expect(saves).toHaveLength(1)
    expect(saves[0]?.hand).toEqual([])
    expect(saves[0]?.whole).toBeUndefined()
    expect(saves[0]?.slots).toHaveLength(2000)
  })
})

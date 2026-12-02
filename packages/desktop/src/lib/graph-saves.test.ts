// What the Graph's window saves of the places it moved (E84 and its
// follow-up): a drag's own places, a run's layout, and a settle's by who
// placed them, an open's naming no one; and the line they go up in, a batch
// at a time (E105).

import type { GraphPlaces } from '@aleph/shared'
import { describe, expect, it, vi } from 'vitest'
import { movementSavedAs, placesSaved, placesSaver, SAVE_BATCH } from './graph-saves.js'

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

describe('the line the places go up in (E105)', () => {
  /** A batch named `k`, by its seq. */
  const batch = (k: number): GraphPlaces => ({ seq: k, slots: [k], x: [0], y: [0] })
  /** A save that records its start and end, answering after a timer; `fails` names the batches that reject. */
  function recorder(fails: ReadonlySet<number> = new Set()) {
    const log: string[] = []
    const save = (places: GraphPlaces) =>
      new Promise<number>((resolve, reject) => {
        log.push(`start ${String(places.seq)}`)
        setTimeout(() => {
          log.push(`end ${String(places.seq)}`)
          if (fails.has(places.seq)) reject(new Error(`batch ${String(places.seq)}`))
          else resolve(1)
        }, 5)
      })
    return { log, save }
  }

  it('sends a run’s batches one at a time, each after the answer to the one before', async () => {
    const { log, save } = recorder()
    await placesSaver(save)([batch(1), batch(2), batch(3)])
    expect(log).toEqual(['start 1', 'end 1', 'start 2', 'end 2', 'start 3', 'end 3'])
  })

  it('a drop made while a run goes up waits for the run’s last batch', async () => {
    const { log, save } = recorder()
    const saveInTurns = placesSaver(save)
    const run = saveInTurns([batch(1), batch(2)])
    const drop = saveInTurns([batch(9)])
    await Promise.all([run, drop])
    expect(log).toEqual(['start 1', 'end 1', 'start 2', 'end 2', 'start 9', 'end 9'])
  })

  it('a failed batch ends its call’s other batches, logged once, and the next call goes on', async () => {
    const { log, save } = recorder(new Set([1]))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const saveInTurns = placesSaver(save)
      const run = saveInTurns([batch(1), batch(2), batch(3)])
      const drop = saveInTurns([batch(9)])
      await Promise.all([run, drop])
      expect(log).toEqual(['start 1', 'end 1', 'start 9', 'end 9'])
      expect(logged).toHaveBeenCalledTimes(1)
    } finally {
      logged.mockRestore()
    }
  })

  it('cuts a run of 45,000 places into batches of 20,000, 20,000 and 5,000', () => {
    const saves = placesSaved(
      scene(45_000),
      Array.from({ length: 45_000 }, (_, i) => i),
      'layout',
      SAVE_BATCH,
    )
    expect(saves.map((save) => [save.seq, save.slots.length, save.x.length, save.y.length, save.whole])).toEqual([
      [4, 20_000, 20_000, 20_000, true],
      [4, 20_000, 20_000, 20_000, true],
      [4, 5_000, 5_000, 5_000, true],
    ])
    expect(saves[1]?.slots[0]).toBe(10 + 20_000)
    expect(placesSaved(scene(3), [0, 1, 2], 'own', SAVE_BATCH)[0]?.whole).toBeUndefined()
  })
})

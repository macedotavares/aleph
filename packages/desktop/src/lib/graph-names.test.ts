// The Graph's ids and labels by slot (EA14d, part 3): what a tick asks goes
// as one read, a slot already out waits on its read, one forgotten while
// out is read again, and the store keeps the last it was asked.

import { describe, expect, it } from 'vitest'
import type { GraphNames as NamesAnswer } from '@aleph/shared'
import { GraphNames } from './graph-names.js'

/** A main process whose names a test sets, and the reads it answered. */
function main() {
  const names = new Map<number, [id: string, label: string]>()
  const reads: number[][] = []
  const held: Array<() => void> = []
  let holding = false
  const read = (slots: number[]): Promise<NamesAnswer> => {
    reads.push(slots)
    // Read when the answer leaves, as the main process answers.
    const answer = (): NamesAnswer => ({
      slots,
      ids: slots.map(s => names.get(s)?.[0] ?? null),
      labels: slots.map(s => names.get(s)?.[1] ?? null),
    })
    if (!holding) return Promise.resolve(answer())
    return new Promise(resolve => held.push(() => resolve(answer())))
  }
  return {
    names,
    reads,
    read,
    hold: () => {
      holding = true
    },
    answer: () => {
      holding = false
      for (const go of held.splice(0)) go()
    },
  }
}

describe('GraphNames', () => {
  it('reads what a tick asks as one read, and a slot asked again waits on it', async () => {
    const m = main()
    for (let s = 0; s < 4; s++) m.names.set(s, [`id${s}`, `Label ${s}`])
    const store = new GraphNames(m.read)
    m.hold()
    const first = store.want([0, 1])
    const second = store.want([1, 2])
    await Promise.resolve()
    m.answer()
    await Promise.all([first, second])
    expect(m.reads).toEqual([[0, 1, 2]])
    expect(store.id(2)).toBe('id2')
    expect(store.label(1)).toBe('Label 1')
    // Held: no read.
    await store.want([0, 1, 2])
    expect(m.reads).toHaveLength(1)
  })

  it('reads a slot forgotten while its read is out again, and keeps the later answer', async () => {
    const m = main()
    m.names.set(0, ['a', 'Before'])
    const store = new GraphNames(m.read)
    const heard: number[][] = []
    store.onForget(slots => heard.push([...slots]))
    m.hold()
    const asked = store.want([0])
    await Promise.resolve()
    // Renamed while the read is out: the answer it gets may be the old one.
    store.forget([0])
    m.names.set(0, ['a', 'After'])
    m.answer()
    await Promise.resolve()
    m.answer()
    await asked
    expect(store.label(0)).toBe('After')
    expect(m.reads).toEqual([[0], [0]])
    // Forgotten while held: heard, and read again when next asked.
    store.forget([0])
    expect(heard).toEqual([[0]])
    expect(store.label(0)).toBeUndefined()
  })

  it('remembers a slot the main process holds no node at until it is forgotten', async () => {
    const m = main()
    const store = new GraphNames(m.read)
    await store.want([7])
    expect(store.isMissing(7)).toBe(true)
    await store.want([7])
    expect(m.reads).toHaveLength(1)
    m.names.set(7, ['n', 'New'])
    store.forget([7])
    await store.want([7])
    expect(store.isMissing(7)).toBe(false)
    expect(store.id(7)).toBe('n')
  })

  it('keeps the last it read or used, and forgets every one when the graph opens whole', async () => {
    const m = main()
    for (let s = 0; s < 10; s++) m.names.set(s, [`id${s}`, `L${s}`])
    const store = new GraphNames(m.read, 4)
    await store.want([0, 1, 2, 3])
    store.touch([0])
    await store.want([4, 5])
    // 1 and 2 were the oldest; 0 was used since.
    expect([0, 1, 2, 3, 4, 5].map(s => store.id(s) !== undefined)).toEqual([true, false, false, true, true, true])
    // A read larger than it keeps keeps all of itself.
    await store.want([6, 7, 8, 9, 1, 2])
    expect([6, 7, 8, 9, 1, 2].every(s => store.id(s) !== undefined)).toBe(true)
    store.forgetAll()
    expect([0, 3, 4, 5, 6].some(s => store.id(s) !== undefined)).toBe(false)
  })

  it('cuts a large ask into calls the main process answers between others', async () => {
    const m = main()
    const slots = Array.from({ length: 12_000 }, (_, i) => i)
    for (const s of slots) m.names.set(s, [`id${s}`, ''])
    const store = new GraphNames(m.read)
    await store.want(slots)
    expect(m.reads.map(r => r.length)).toEqual([5_000, 5_000, 2_000])
    expect(store.id(11_999)).toBe('id11999')
  })

  it('shows a label as its node shows it, and tells the slots holding a formula when that changes (#1641)', async () => {
    const m = main()
    m.names.set(0, ['id0', 'we have {=Left} left'])
    m.names.set(1, ['id1', 'a plain name'])
    let value = '12'
    const store = new GraphNames(m.read, undefined, (_id, label) => label.replace('{=Left}', value))
    const told: number[][] = []
    store.onForget((slots) => told.push([...slots]))
    await store.want([0, 1])
    expect(store.label(0)).toBe('we have 12 left')
    expect(store.label(1)).toBe('a plain name')
    value = '30'
    store.relabel()
    expect(told).toEqual([[0]])
    expect(store.label(0)).toBe('we have 30 left')
    expect(m.reads).toHaveLength(1)
  })
})

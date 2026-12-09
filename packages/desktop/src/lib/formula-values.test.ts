// The window's store of formula values (FX2, docs/plans/fx2-formula-rows.md
// 2.4): seeded from a row's facts, heard for its formula from then on, read
// in one call however many cells ask in a turn.

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { KeptFormula } from '@aleph/shared'

const read = vi.hoisted(() => vi.fn<(ids: string[]) => Promise<Record<string, KeptFormula>>>())
vi.mock('./formula-ipc.js', () => ({ readFormulaValues: read }))

const { forgetFormulaValues, formulaValueOf, holdFormulaValue, noteFormulaValues, subscribeFormulaValues } = await import('./formula-values.js')

const num = (value: number): KeptFormula => ({ value: { kind: 'number', value } })
const PENDING: KeptFormula = { pending: true }

/** A DataVersion's `subscribe`: the topics heard, and a way to notify one. */
function topics() {
  const heard = new Map<string, Set<() => void>>()
  const subscribe: Mock<(topic: string, cb: () => void) => () => void> = vi.fn((topic: string, cb: () => void) => {
    const set = heard.get(topic) ?? new Set()
    set.add(cb)
    heard.set(topic, set)
    return () => {
      set.delete(cb)
    }
  })
  const notify = (topic: string) => {
    for (const cb of heard.get(topic) ?? []) cb()
  }
  return { subscribe, notify, heard }
}

const turn = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the formula values store', () => {
  beforeEach(() => {
    read.mockReset()
    read.mockResolvedValue({})
  })
  afterEach(() => {
    forgetFormulaValues()
  })

  it('takes a row’s fact when it holds none, and asks for nothing then', async () => {
    const { subscribe } = topics()
    holdFormulaValue('f', num(965), subscribe)
    await turn()
    expect(formulaValueOf('f')).toEqual(num(965))
    expect(read).not.toHaveBeenCalled()
  })

  it('reads a pending fact at once, and the cells hear the value', async () => {
    const { subscribe } = topics()
    read.mockResolvedValue({ f: num(12) })
    const heard = vi.fn()
    const off = subscribeFormulaValues(heard)
    holdFormulaValue('f', PENDING, subscribe)
    await turn()
    expect(read).toHaveBeenCalledWith(['f'])
    expect(formulaValueOf('f')).toEqual(num(12))
    expect(heard).toHaveBeenCalledTimes(1)
    off()
  })

  it('reads a formula again when its topic is notified, every held one at a rebuild, in one call a turn', async () => {
    const { subscribe, notify } = topics()
    holdFormulaValue('a', num(1), subscribe)
    holdFormulaValue('b', num(2), subscribe)
    // A second cell of the same formula subscribes nothing more.
    holdFormulaValue('a', num(1), subscribe)
    expect(subscribe.mock.calls.map(([topic]) => topic).sort()).toEqual(['formula:a', 'formula:b', 'formulas'])
    read.mockResolvedValue({ a: num(10) })
    notify('formula:a')
    await turn()
    expect(read).toHaveBeenLastCalledWith(['a'])
    expect(formulaValueOf('a')).toEqual(num(10))
    expect(formulaValueOf('b')).toEqual(num(2))
    read.mockResolvedValue({ a: num(11), b: num(22) })
    notify('formulas')
    notify('formula:b')
    await turn()
    expect(read).toHaveBeenCalledTimes(2)
    expect(read.mock.lastCall?.[0].sort()).toEqual(['a', 'b'])
    expect(formulaValueOf('b')).toEqual(num(22))
  })

  it('keeps a held value over a fact a row brings later, and tells no cell of a value that didn’t change', () => {
    const { subscribe } = topics()
    holdFormulaValue('f', num(5), subscribe)
    holdFormulaValue('f', num(4), subscribe)
    expect(formulaValueOf('f')).toEqual(num(5))
    const heard = vi.fn()
    const off = subscribeFormulaValues(heard)
    noteFormulaValues({ f: num(5) })
    expect(heard).not.toHaveBeenCalled()
    noteFormulaValues({ f: num(6) })
    expect(heard).toHaveBeenCalledTimes(1)
    off()
  })

  it('starts afresh with a new provider, and lets the old one go', () => {
    const first = topics()
    holdFormulaValue('f', num(1), first.subscribe)
    const second = topics()
    holdFormulaValue('g', num(2), second.subscribe)
    expect([...first.heard.values()].every((set) => set.size === 0)).toBe(true)
    expect(second.subscribe.mock.calls.map(([topic]) => topic).sort()).toEqual(['formula:g', 'formulas'])
    expect(formulaValueOf('f')).toBeUndefined()
  })
})

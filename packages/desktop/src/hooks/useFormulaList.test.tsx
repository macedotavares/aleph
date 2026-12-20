// A formula's list under its row (FX6, docs/plans/fx6-nodes-and-lists.md
// D20, D25, D27, D28): what the window reads for it, and when.
//
// The first 50 items come from the summary the formula's cell already holds,
// with no call; the rest through `read_formula_items`. Node items are rows
// read by their ids, each read again only as a landing names it. An item that
// leaves while the user works in the list stays until they move on.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useLayoutEffect, type ReactNode } from 'react'
import { LIST_HEAD, type BlockWithPlacement, type FormulaListValue, type FormulaValue, type KeptFormula } from '@aleph/shared'
import { DataVersionProvider, useDataVersion } from '../contexts/DataVersion.js'
import { readFormulaItems } from '../lib/formula-ipc.js'
import { forgetFormulaValues, noteFormulaValues } from '../lib/formula-values.js'
import { localDataService } from '../services/local-data-service.js'
import { mockedMethod } from '../../test-support/mocked-method.js'
import { LIST_MORE, useFormulaList, useKeptList, useOpensFirstList } from './useFormulaList.js'

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlockRow: vi.fn(async () => null),
  },
}))
vi.mock('../lib/formula-ipc.js', () => ({
  readFormulaItems: vi.fn(async () => ({ pending: true })),
}))

const getRow = mockedMethod(localDataService, 'getBlockRow')
const readItems = vi.mocked(readFormulaItems)

const rowOf = (id: string, content = id): BlockWithPlacement => ({
  block: { id, content, type: null, kind: null, createdAt: 0, updatedAt: 0 },
  placement: { id: `p-${id}`, blockId: id, parentId: null, position: id, createdAt: 0 },
  placementCount: 1,
  referenceCount: 0,
})
const text = (value: string): FormulaValue => ({ kind: 'text', value })
const number = (value: number): FormulaValue => ({ kind: 'number', value })

let rev = 0
/** A list of nodes as the keeper keeps it: its length, and its first 50 ids. */
function nodes(ids: readonly string[], length = ids.length): FormulaListValue {
  const first = ids.slice(0, LIST_HEAD)
  return { kind: 'list', of: 'nodes', length, head: first.map(text), nodes: first, rev: ++rev }
}
/** A list of plain values, likewise. */
function values(all: readonly number[], length = all.length): FormulaListValue {
  return { kind: 'list', of: 'values', length, head: all.slice(0, LIST_HEAD).map(number), rev: ++rev }
}
const numbered = (count: number, from = 0) => Array.from({ length: count }, (_, i) => `n${from + i}`)

const wrapper = ({ children }: { children: ReactNode }) => <DataVersionProvider>{children}</DataVersionProvider>

/** The list of the formula `id`, drawn in a region the test can work inside. */
function renderList(id: string, first: FormulaListValue) {
  const region = document.createElement('div')
  const field = document.createElement('input')
  region.append(field)
  const root = document.getElementById('root') ?? document.body
  root.append(region)
  const holdWithin = { current: region }
  // What was leaving in each commit that changed the rows, read as a row's layout effect reads it.
  const leavingSeen: string[][] = []
  const hook = renderHook(
    ({ list }: { list: FormulaListValue }) => {
      const shown = useFormulaList(id, list, holdWithin)
      useLayoutEffect(() => {
        leavingSeen.push([...shown.leaving.current])
      }, [shown.rows, shown.leaving])
      return { shown, bump: useDataVersion().bump }
    },
    { wrapper, initialProps: { list: first } },
  )
  return { ...hook, region, field, leavingSeen }
}

const idsShown = (rows: readonly BlockWithPlacement[]) => rows.map((r) => r.block.id)

beforeEach(() => {
  getRow.mockReset()
  getRow.mockImplementation(async (id: string) => rowOf(id))
  readItems.mockReset()
  readItems.mockResolvedValue({ pending: true })
  forgetFormulaValues()
})

describe('useFormulaList', () => {
  it('shows a list of nodes as rows, in order, from the summary alone', async () => {
    const { result } = renderList('f-nodes', nodes(['a', 'b', 'c']))
    await waitFor(() => {
      expect(idsShown(result.current.shown.rows)).toEqual(['a', 'b', 'c'])
    })
    expect(readItems).not.toHaveBeenCalled()
    expect(result.current.shown.more).toBe(0)
    expect(result.current.shown.values).toEqual([])
  })

  it('leaves out a node that is gone or in the Trash', async () => {
    getRow.mockImplementation(async (id: string) => (id === 'b' ? null : rowOf(id)))
    const { result } = renderList('f-gone', nodes(['a', 'b', 'c']))
    await waitFor(() => {
      expect(idsShown(result.current.shown.rows)).toEqual(['a', 'c'])
    })
  })

  it('shows a list of plain values, with no row read', async () => {
    const { result } = renderList('f-values', values([5, 4, 3]))
    await waitFor(() => {
      expect(result.current.shown.values).toEqual([number(5), number(4), number(3)])
    })
    expect(result.current.shown.rows).toEqual([])
    expect(getRow).not.toHaveBeenCalled()
    expect(readItems).not.toHaveBeenCalled()
  })

  it('shows 50 items first, and the next 200 at each press of Show more', async () => {
    const all = numbered(300)
    readItems.mockImplementation(async ({ from, count }) => ({ of: 'nodes', total: all.length, ids: all.slice(from, from + count) }))
    const { result } = renderList('f-more', nodes(all))
    await waitFor(() => {
      expect(result.current.shown.rows).toHaveLength(LIST_HEAD)
    })
    expect(result.current.shown.more).toBe(250)
    expect(readItems).not.toHaveBeenCalled()

    act(() => {
      result.current.shown.showMore()
    })
    await waitFor(() => {
      expect(result.current.shown.rows).toHaveLength(LIST_HEAD + LIST_MORE)
    })
    expect(readItems).toHaveBeenLastCalledWith({ id: 'f-more', from: LIST_HEAD, count: LIST_MORE })
    expect(result.current.shown.more).toBe(50)
    expect(idsShown(result.current.shown.rows).slice(48, 52)).toEqual(['n48', 'n49', 'n50', 'n51'])

    act(() => {
      result.current.shown.showMore()
    })
    await waitFor(() => {
      expect(result.current.shown.rows).toHaveLength(300)
    })
    expect(readItems).toHaveBeenLastCalledWith({ id: 'f-more', from: LIST_HEAD, count: 250 })
    expect(result.current.shown.more).toBe(0)
  })

  it('reads the plain values past the first 50 the same way', async () => {
    const all = Array.from({ length: 60 }, (_, i) => i)
    readItems.mockImplementation(async ({ from, count }) => ({ of: 'values', total: all.length, values: all.slice(from, from + count).map(number) }))
    const { result } = renderList('f-more-values', values(all))
    await waitFor(() => {
      expect(result.current.shown.values).toHaveLength(LIST_HEAD)
    })
    expect(result.current.shown.more).toBe(10)
    act(() => {
      result.current.shown.showMore()
    })
    await waitFor(() => {
      expect(result.current.shown.values).toHaveLength(60)
    })
    expect(result.current.shown.values[59]).toEqual(number(59))
  })

  it('keeps what it shows while the main process works the formula out', async () => {
    const all = numbered(80)
    const { result } = renderList('f-pending', nodes(all))
    await waitFor(() => {
      expect(result.current.shown.rows).toHaveLength(LIST_HEAD)
    })
    // The answer is pending: nothing changes, and nothing is dropped.
    act(() => {
      result.current.shown.showMore()
    })
    await waitFor(() => {
      expect(readItems).toHaveBeenCalledTimes(1)
    })
    expect(result.current.shown.rows).toHaveLength(LIST_HEAD)
  })

  it('reads again only the row a landing names', async () => {
    const { result } = renderList('f-named', nodes(['a', 'b', 'c']))
    await waitFor(() => {
      expect(idsShown(result.current.shown.rows)).toEqual(['a', 'b', 'c'])
    })
    expect(getRow).toHaveBeenCalledTimes(3)
    const [a, , c] = result.current.shown.rows
    getRow.mockImplementation(async (id: string) => rowOf(id, id === 'b' ? 'b, ticked' : id))
    act(() => {
      result.current.bump(['block:b', 'formula-list:f-named'])
    })
    await waitFor(() => {
      expect(result.current.shown.rows.map((r) => r.block.content)).toEqual(['a', 'b, ticked', 'c'])
    })
    expect(getRow).toHaveBeenCalledTimes(4)
    expect(getRow).toHaveBeenLastCalledWith('b')
    // The rows no landing named are the same objects: their rows draw nothing again.
    expect(result.current.shown.rows[0]).toBe(a)
    expect(result.current.shown.rows[2]).toBe(c)
  })

  it('takes the new list as it lands, reading only the nodes that are new', async () => {
    const { result, rerender, leavingSeen } = renderList('f-new', nodes(['a', 'b']))
    await waitFor(() => {
      expect(idsShown(result.current.shown.rows)).toEqual(['a', 'b'])
    })
    rerender({ list: nodes(['b', 'c']) })
    await waitFor(() => {
      expect(idsShown(result.current.shown.rows)).toEqual(['b', 'c'])
    })
    expect(getRow.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'c'])
    // A recalculation is no leave: the row that went just goes.
    expect(leavingSeen.flat()).toEqual([])
  })

  it('keeps an item that left while the user works in the list, and lets it go at the next press outside', async () => {
    const { result, rerender, region, field, leavingSeen } = renderList('f-held', nodes(['a', 'b', 'c']))
    await waitFor(() => {
      expect(idsShown(result.current.shown.rows)).toEqual(['a', 'b', 'c'])
    })
    act(() => {
      field.focus()
    })
    getRow.mockImplementation(async (id: string) => rowOf(id, id === 'b' ? 'b, done' : id))
    rerender({ list: nodes(['a', 'c']) })
    await waitFor(() => {
      expect(result.current.shown.rows.map((r) => r.block.content)).toEqual(['a', 'b, done', 'c'])
    })
    // A press inside the list keeps it.
    act(() => {
      field.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(idsShown(result.current.shown.rows)).toEqual(['a', 'b', 'c'])

    const outside = document.createElement('button')
    region.parentElement?.append(outside)
    act(() => {
      outside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    await waitFor(() => {
      expect(idsShown(result.current.shown.rows)).toEqual(['a', 'c'])
    })
    // The commit that took it away named it as leaving, so its row leaves as a removed row does; after it, nothing is.
    expect(leavingSeen.at(-1)).toEqual(['b'])
    await waitFor(() => {
      expect(result.current.shown.leaving.current.size).toBe(0)
    })
    outside.remove()
    region.remove()
  })
})

describe('useKeptList', () => {
  const kept = (value: KeptFormula) => value
  const list = nodes(['a', 'b'])

  it('gives the row’s own fact until the store holds a value, then the store’s', () => {
    const { result, rerender } = renderHook(({ fact }: { fact: KeptFormula | undefined }) => useKeptList('k-fact', fact), {
      initialProps: { fact: kept({ value: list }) },
    })
    expect(result.current).toBe(list)
    // The store's copy says the same: the list is the one held, so nothing under the row reads again.
    act(() => {
      noteFormulaValues({ 'k-fact': { value: { ...list } } })
    })
    rerender({ fact: kept({ value: list }) })
    expect(result.current).toBe(list)
    const next = nodes(['a'])
    act(() => {
      noteFormulaValues({ 'k-fact': { value: next } })
    })
    expect(result.current).toBe(next)
  })

  it('keeps the last list while the formula is worked out again', () => {
    const { result } = renderHook(() => useKeptList('k-pending', { value: list }))
    act(() => {
      noteFormulaValues({ 'k-pending': { pending: true } })
    })
    expect(result.current).toBe(list)
  })

  it('gives none for one value, an error, or a row that is no formula', () => {
    const { result } = renderHook(() => useKeptList('k-one', { value: list }))
    act(() => {
      noteFormulaValues({ 'k-one': { value: number(3) } })
    })
    expect(result.current).toBeNull()
    expect(renderHook(() => useKeptList(null, { value: list })).result.current).toBeNull()
    expect(renderHook(() => useKeptList('k-none', undefined)).result.current).toBeNull()
  })
})

describe('useOpensFirstList', () => {
  function renderOpens(listed: boolean, editing: boolean) {
    const open = vi.fn()
    const hook = renderHook(
      (props: { listed: boolean; editing: boolean }) => {
        useOpensFirstList(props.listed, props.editing, open)
      },
      { initialProps: { listed, editing } },
    )
    return { ...hook, open }
  }

  it('opens the row once when its value becomes a list as its editor closes', () => {
    const { rerender, open } = renderOpens(false, false)
    rerender({ listed: false, editing: true })
    rerender({ listed: false, editing: false })
    expect(open).not.toHaveBeenCalled()
    // The save lands and the keeper answers: the first list.
    rerender({ listed: true, editing: false })
    expect(open).toHaveBeenCalledTimes(1)
    // Folded by hand after, the row stays folded as the list changes.
    rerender({ listed: false, editing: false })
    rerender({ listed: true, editing: false })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('opens it when the list is there as the editor closes', () => {
    const { rerender, open } = renderOpens(false, true)
    rerender({ listed: true, editing: true })
    expect(open).not.toHaveBeenCalled()
    rerender({ listed: true, editing: false })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('leaves a row that listed items before the edit as the user folded it', () => {
    const { rerender, open } = renderOpens(true, false)
    rerender({ listed: true, editing: true })
    rerender({ listed: true, editing: false })
    expect(open).not.toHaveBeenCalled()
  })

  it('opens nothing for a list that arrives with no edit, or long after one', () => {
    vi.useFakeTimers()
    try {
      const first = renderOpens(false, false)
      first.rerender({ listed: true, editing: false })
      expect(first.open).not.toHaveBeenCalled()

      const late = renderOpens(false, true)
      late.rerender({ listed: false, editing: false })
      vi.advanceTimersByTime(5000)
      late.rerender({ listed: true, editing: false })
      expect(late.open).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

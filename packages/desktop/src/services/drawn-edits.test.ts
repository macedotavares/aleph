// The rows a day draws from no block, in the window (backlog #1586,
// docs/plans/calendar-tags.md, part 3): the ids each one keeps
// (`lib/drawn-rows.ts`), where it stands among the day's own rows, the
// `drawn` ops a gesture needs ahead of its own (`drawn-edits.ts`), and the
// writes that make a copy before they run (`drawn-writes.ts`). The main
// process is a stand-in, and the lists the window shows a map.

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { listKey, present, type BlockWithPlacement, type DrawnOp, type DrawnTemplate, type NewRowOpts, type OutlineOp } from '@aleph/shared'
import { dropDrawnTemplate, drawnEntry, drawnQueries, drawnUnder, takeDrawnTemplate, withDrawnRows } from '../lib/drawn-rows.js'
import { setBumpBridge, type LandingBridge } from './data-version-bridge.js'
import { drawnAhead, makeDrawn } from './drawn-edits.js'
import { NAMES_A_ROW, makingDrawnRows } from './drawn-writes.js'
import type { LocalDataService } from './local-data-service.js'
import { historyStore } from './history/history-store.js'

const mocks = vi.hoisted(() => ({ apply: vi.fn(), drawnSearch: vi.fn() }))
vi.mock('./local-data-service.js', () => ({ rawLocalDataService: { applyOutlineEdit: mocks.apply } }))
vi.mock('../lib/calendar-ipc.js', () => ({ executeDrawnSearch: mocks.drawnSearch }))

const DAY = 'day'
const AT = Date.UTC(2026, 9, 1, 9)
const row = (id: string, parentId: string, position: string): BlockWithPlacement => ({
  block: { id, content: id, type: null, kind: null, createdAt: AT, updatedAt: AT },
  placement: { id: `p-${id}`, blockId: id, parentId, position, createdAt: AT, isReference: false },
  placementCount: 1,
  referenceCount: 1,
})

// The Template: first (with under beneath it), second, third.
const TEMPLATE: DrawnTemplate = {
  nodeId: DAY,
  rows: [
    { sourceId: 'first', row: row('x1', DAY, 'a0') },
    { sourceId: 'under', row: row('x2', 'x1', 'a0') },
    { sourceId: 'second', row: row('x3', DAY, 'a1') },
    { sourceId: 'third', row: row('x4', DAY, 'a2') },
  ],
  reads: { blocks: [], lists: [] },
}

let lists: Map<string, BlockWithPlacement[]>
let landed: OutlineOp[][]
let record: MockInstance<typeof historyStore.recordStep>
let closed = 0
let stopHearing = (): void => {}

beforeEach(() => {
  lists = new Map()
  landed = []
  const bridge: LandingBridge = {
    bump: vi.fn<LandingBridge['bump']>(),
    hear: vi.fn<LandingBridge['hear']>(),
    notify: vi.fn<LandingBridge['notify']>(),
    landEdit: (ops) => {
      landed.push([...ops])
      return 1
    },
    settleEdit: vi.fn<LandingBridge['settleEdit']>(),
    editRows: () => undefined,
    shownList: (key) => lists.get(key),
  }
  setBumpBridge(bridge)
  record = vi.spyOn(historyStore, 'recordStep')
  closed = 0
  stopHearing = historyStore.onStepClosed(() => closed++)
  mocks.apply.mockReset()
  mocks.drawnSearch.mockReset()
  mocks.apply.mockResolvedValue({ receipts: [] })
  historyStore.clear()
})

afterEach(() => {
  stopHearing()
  dropDrawnTemplate(DAY)
  setBumpBridge(null)
  vi.restoreAllMocks()
})

/** The day's drawn rows, by the Template row each shows. */
function draw(): Record<'first' | 'under' | 'second' | 'third', BlockWithPlacement> {
  const rows = takeDrawnTemplate(DAY, TEMPLATE)
  const [first, under, second, third] = rows
  return { first: present(first), under: present(under), second: present(second), third: present(third) }
}
const sources = (ops: readonly OutlineOp[]): string[] => ops.filter((o): o is DrawnOp => o.kind === 'drawn').map((o) => o.sourceId)

describe('the rows a day draws', () => {
  it('keep their ids from one read to the next, a row under a drawn row under that row’s', () => {
    const one = draw()
    const two = draw()
    expect(two.first.block.id).toBe(one.first.block.id)
    expect(two.first.placement.id).toBe(one.first.placement.id)
    expect(one.first.block.id).not.toBe('x1')
    expect(one.under.placement.parentId).toBe(one.first.block.id)
    expect(drawnEntry(one.second.block.id)?.sourceId).toBe('second')
    expect(drawnEntry(one.second.placement.id)?.sourceId).toBe('second')
    expect(drawnUnder(DAY).map((e) => e.sourceId)).toEqual(['first', 'second', 'third'])
  })

  it('are no rows once the day leaves the screen, or draws nothing', () => {
    const one = draw()
    dropDrawnTemplate(DAY)
    expect(drawnEntry(one.first.block.id)).toBeUndefined()
    draw()
    expect(takeDrawnTemplate(DAY, null)).toEqual([])
    expect(drawnEntry(one.first.block.id)).toBeUndefined()
  })

  it('stand among the day’s own rows by position, and a row whose copy the list holds is the list’s', () => {
    const d = draw()
    const drawn = Object.values(d)
    const own = row('mine', DAY, 'a1V')
    expect(withDrawnRows(DAY, [own], drawn).map((r) => r.block.id)).toEqual([d.first.block.id, d.second.block.id, 'mine', d.third.block.id])
    const copy = { ...d.second, block: { ...d.second.block, content: 'written' } }
    const withCopy = withDrawnRows(DAY, [copy, own], drawn)
    expect(withCopy.map((r) => r.block.content)).toEqual(['x1', 'written', 'mine', 'x4'])
    const stored = [own]
    expect(withDrawnRows('elsewhere', stored, drawn)).toBe(stored)
  })
})

describe('a gesture on a drawn row', () => {
  it('makes the row, the row it stands under and the rows above it, in the Template’s order', () => {
    const d = draw()
    const text: OutlineOp = { kind: 'text', blockId: d.second.block.id, content: 'more', before: 'x3', at: AT }
    const ahead = drawnAhead([text], AT)
    expect(sources(ahead?.ops ?? [])).toEqual(['first', 'second'])
    expect(ahead?.ops[1]).toMatchObject({ nodeId: DAY, blockId: d.second.block.id, placementId: d.second.placement.id, parentId: DAY, position: 'a1', at: AT })
    const under: OutlineOp = { kind: 'task', blockId: d.under.block.id, before: null, after: 'todo', at: AT }
    expect(sources(drawnAhead([under], AT)?.ops ?? [])).toEqual(['first', 'under'])
  })

  it('makes nothing for a row whose copy the list holds, or for an edit naming no drawn row', () => {
    const d = draw()
    lists.set(listKey(DAY), [d.first, d.second])
    const text: OutlineOp = { kind: 'text', blockId: d.second.block.id, content: 'more', before: 'x3', at: AT }
    expect(drawnAhead([text], AT)).toBeNull()
    expect(drawnAhead([{ kind: 'text', blockId: 'other', content: 'a', before: 'b', at: AT }], AT)).toBeNull()
    const third: OutlineOp = { kind: 'text', blockId: d.third.block.id, content: 'more', before: 'x4', at: AT }
    expect(sources(drawnAhead([third], AT)?.ops ?? [])).toEqual(['third'])
  })

  it('a delete makes its row alone', () => {
    const d = draw()
    const trash: OutlineOp = { kind: 'trash', blockId: d.third.block.id, placementId: d.third.placement.id, parentId: DAY }
    expect(sources(drawnAhead([trash], AT)?.ops ?? [])).toEqual(['third'])
  })

  it('a row put among drawn rows makes those before its place and the one after it, and a row put below them all makes none', () => {
    draw()
    const create = (position: string): OutlineOp => ({
      kind: 'create',
      blockId: 'new',
      placementId: 'p-new',
      parentId: DAY,
      position,
      content: '',
      at: AT,
      task: null,
    })
    expect(sources(drawnAhead([create('a0V')], AT)?.ops ?? [])).toEqual(['first', 'second'])
    // Above them all: the first, which then keeps its place under the row.
    expect(sources(drawnAhead([create('Zz')], AT)?.ops ?? [])).toEqual(['first'])
    // Below them all: the day's own row is written, and the Template's rows stay drawn.
    expect(drawnAhead([create('a5')], AT)).toBeNull()
  })
})

describe('a write that goes the main process’s way', () => {
  // A stand-in for the data service: three of its calls, each noting when it ran.
  const service = (calls: string[]) =>
    makingDrawnRows({
      addTag: (id: string, _tag: string) => {
        calls.push(`addTag ${id} after ${mocks.apply.mock.calls.length}`)
        return Promise.resolve()
      },
      trashBlock: (id: string) => {
        calls.push(`trashBlock ${id} after ${mocks.apply.mock.calls.length}`)
        return Promise.resolve()
      },
      getBlock: (id: string) => {
        calls.push(`getBlock ${id}`)
        return Promise.resolve(null)
      },
      createBlock: (_content: string, _type: null, parentId: string, _position: string, _opts?: NewRowOpts) => {
        calls.push(`createBlock ${parentId} after ${mocks.apply.mock.calls.length}`)
        return Promise.resolve()
      },
    })

  it('makes the copy first, in the undo step the write records in, then runs', async () => {
    const d = draw()
    const calls: string[] = []
    await service(calls).addTag(d.second.block.id, 'entry')
    expect(sources(present(landed[0]))).toEqual(['first', 'second'])
    expect(sources((present(mocks.apply.mock.calls[0])[0] as { ops: OutlineOp[] }).ops)).toEqual(['first', 'second'])
    expect(calls).toEqual([`addTag ${d.second.block.id} after 1`])
    // One step, opened here and closed once the write ran.
    expect(closed).toBe(1)
    expect(record).toHaveBeenCalledWith(
      'drawn',
      [expect.objectContaining({ kind: 'createBlock' }), expect.objectContaining({ kind: 'createBlock', blockId: d.second.block.id })],
      null,
    )
  })

  // The key such a row gives is a stand-in: the main process works it out beside the row it names (#2153).
  it('a new row that names the row it goes beside makes the drawn rows before it and the one after it', async () => {
    const made = async (opts: (d: ReturnType<typeof draw>) => NewRowOpts): Promise<string[]> => {
      const d = draw()
      landed.length = 0
      mocks.apply.mockClear()
      const calls: string[] = []
      await service(calls).createBlock('', null, DAY, 'a0', opts(d))
      expect(calls).toEqual([`createBlock ${DAY} after ${mocks.apply.mock.calls.length}`])
      return landed.flatMap((ops) => sources(ops))
    }
    expect(await made((d) => ({ after: d.first.placement.position }))).toEqual(['first', 'second'])
    expect(await made((d) => ({ before: d.second.placement.position }))).toEqual(['first', 'second'])
    expect(await made(() => ({ end: 'first' }))).toEqual(['first'])
    expect(await made((d) => ({ after: d.third.placement.position }))).toEqual([])
    expect(await made(() => ({ end: 'last' }))).toEqual([])
  })

  it('makes a deleted row alone, and leaves a read and a written row as they are', async () => {
    const d = draw()
    const calls: string[] = []
    const s = service(calls)
    await s.trashBlock(d.third.block.id)
    expect(sources(present(landed[0]))).toEqual(['third'])
    await s.getBlock(d.first.block.id)
    await s.addTag('other', 'entry')
    expect(landed).toHaveLength(1)
    expect(calls.slice(1)).toEqual([`getBlock ${d.first.block.id}`, 'addTag other after 1'])
  })

  it('a refused copy drops its step and the write never runs', async () => {
    const d = draw()
    mocks.apply.mockRejectedValue(new Error('refused'))
    const calls: string[] = []
    await expect(service(calls).addTag(d.first.block.id, 'entry')).rejects.toThrow('refused')
    expect(calls).toEqual([])
    // The step the copy was recorded in is dropped with it.
    expect(record).toHaveBeenCalledOnce()
    expect(closed).toBe(1)
  })

  it('typing attaches the copy to the typing’s step and records none of its own', async () => {
    const d = draw()
    await makeDrawn([d.first.block.id], { typing: d.first.block.id, live: 'x1!' })
    expect(sources(present(landed[0]))).toEqual(['first'])
    expect(record).not.toHaveBeenCalled()
  })

  it('wraps only writes the data service has', () => {
    // Checked by the compiler: a name the service drops stops this file building.
    const names: ReadonlyArray<keyof LocalDataService> = NAMES_A_ROW
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('a search row a day draws (part 4)', () => {
  const QUERY = { filter: { kind: 'text', text: 'plumber' } } as const
  const search = (calls: string[]) =>
    makingDrawnRows({
      getSearchQuery: (id: string) => {
        calls.push(`getSearchQuery ${id}`)
        return Promise.resolve(null)
      },
      executeSearchQuery: (id: string, _query: unknown) => {
        calls.push(`executeSearchQuery ${id}`)
        return Promise.resolve([])
      },
    })
  /** The day's rows, its third a search with the Template search's query. */
  function drawSearch(): BlockWithPlacement {
    const rows = takeDrawnTemplate(DAY, { ...TEMPLATE, rows: TEMPLATE.rows.map((r) => (r.sourceId === 'third' ? { ...r, query: QUERY } : r)) })
    return present(rows[3])
  }

  it('reads its query from the row it came with, and runs it for the day with nothing asked of the kept searches', async () => {
    const row = drawSearch()
    mocks.drawnSearch.mockResolvedValue(['a result'])
    const calls: string[] = []
    const s = search(calls)
    expect(await s.getSearchQuery(row.block.id)).toEqual(QUERY)
    expect(await s.executeSearchQuery(row.block.id, QUERY)).toEqual(['a result'])
    // Under the day, and on it.
    expect(mocks.drawnSearch).toHaveBeenCalledWith('third', DAY, DAY, QUERY)
    expect(calls).toEqual([])
    expect(drawnQueries(DAY)).toEqual(new Map([[row.block.id, JSON.stringify(QUERY)]]))
  })

  it('is a search node like any other once its copy stands in the list, and so is every other row', async () => {
    const row = drawSearch()
    lists.set(listKey(DAY), [row])
    const calls: string[] = []
    const s = search(calls)
    await s.getSearchQuery(row.block.id)
    await s.executeSearchQuery(row.block.id, QUERY)
    await s.getSearchQuery('other')
    expect(calls).toEqual([`getSearchQuery ${row.block.id}`, `executeSearchQuery ${row.block.id}`, 'getSearchQuery other'])
  })
})

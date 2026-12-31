// What a drag of a selection carries (backlog #2307): its outermost rows. A selected row under a selected
// row rides with it and stays under it, where it used to be carried on its own and land beside it. The pane
// holds a real model of its rows, and a tab stands under the pointer, so what the drop is handed is what the
// drag gathered. jsdom lays nothing out, so the boxes are stood in. Every name is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { present } from '@aleph/shared'
import { RANK, RowsModel, type RowFacts } from '../../lib/visible-rows.js'
import type { DraggedRows } from '../../hooks/tab-drop.js'
import { useOutlinerDnD } from './useOutlinerDnD.js'

const mocks = vi.hoisted(() => ({
  selected: new Set<string>(),
  // The same functions at every render, as the contexts give: new ones would take the listeners off mid-drag.
  bump: () => {},
  clear: () => {},
  dropOnTab: vi.fn<(drag: DraggedRows) => Promise<void>>(),
  outliner: {
    rows: null as RowsModel | null,
    pins: { set: () => {}, clear: () => {} },
    readOnly: false,
    runWithBlurSuppressed: (write: () => unknown) => Promise.resolve(write()),
    forcePendingFocus: () => {},
  },
}))
vi.mock('../../contexts/OutlinerContext.js', () => ({ useOutlinerContext: () => mocks.outliner, ROW_WANTED_EVENT: 'row-wanted' }))
vi.mock('../../contexts/DataVersion.js', () => ({ useDataVersion: () => ({ bump: mocks.bump, heldList: () => undefined, hiddenIn: () => new Set() }) }))
vi.mock('../../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: vi.fn() }) }))
vi.mock('../../contexts/SelectionContext.js', () => ({ useSelectionContext: () => ({ selectedIds: mocks.selected, clear: mocks.clear }) }))
vi.mock('../../contexts/CollapseContext.js', () => ({
  useCollapseContext: () => ({ isCollapsed: () => false, toggleCollapsed: () => {}, ensureExpanded: () => {} }),
}))
vi.mock('../../hooks/useDropClones.js', () => ({ useDropClones: () => vi.fn() }))
vi.mock('../../hooks/tab-drop.js', () => ({ dropOnTab: mocks.dropOnTab }))
vi.mock('../../lib/tab-drag.js', () => ({
  createTabDrag: () => ({ over: () => ({ kind: 'tab', tabId: 'tab-1', parentId: 'trips', pageName: 'Trips', invalid: false }), end: () => {} }),
}))
vi.mock('../../services/history/index.js', () => ({
  flushTextEdit: () => {},
  historyStore: { batch: (_label: string, run: () => unknown) => Promise.resolve(run()) },
  recordMovePlacement: vi.fn(),
  recordReifyPlacementToWrapper: vi.fn(),
}))
vi.mock('../../services/local-data-service.js', () => ({ localDataService: {} }))

const PAGE = 'packing'

/** One row of the pane: its place, the node it shows and the rows under it. */
interface Row {
  place: string
  block: string
  under?: Row[]
  /** Left out by the window: its list names it and gives its facts, with no element. */
  unmounted?: boolean
}

let pane: HTMLDivElement
let model: RowsModel
const elements = new Map<string, HTMLElement>()

function factsOf(row: Row, parentBlockId: string): RowFacts {
  return {
    key: row.place,
    blockId: row.block,
    placementId: row.place,
    collapseKey: null,
    parentBlockId,
    propertyValueId: null,
    propertyId: null,
    libraryEntry: false,
    notTreePosition: false,
    hidden: false,
    calendar: false,
    placeFixed: false,
    frame: false,
    stayOpen: false,
    foldable: true,
    foldShows: false,
    holds: false,
    task: null,
    content: '',
  }
}

function elementOf(row: Row, parentBlockId: string): HTMLElement {
  const el = document.createElement('div')
  el.className = 'outline-item-row'
  Object.assign(el.dataset, { rowBlockId: row.block, rowKey: row.place, placementId: row.place, parentBlockId })
  const bullet = document.createElement('span')
  bullet.className = 'outline-item-bullet'
  el.append(bullet)
  pane.append(el)
  return el
}

/** Lists `rows` under the row `parent` (null: the page), and everything under each. */
function lay(rows: Row[], parent: number | null = null, parentBlockId = PAGE): void {
  const facts = new Map(rows.map((r) => [r.place, factsOf(r, parentBlockId)]))
  model.setList(
    model.newId(),
    parent,
    [RANK.children],
    rows.map((r) => r.place),
    facts,
  )
  for (const row of rows) {
    if (row.unmounted === true) continue
    const id = model.newId()
    const el = elementOf(row, parentBlockId)
    elements.set(row.place, el)
    model.setEntry(id, parent, row.place, el, facts.get(row.place) ?? null)
    if (row.under !== undefined) lay(row.under, id, row.block)
  }
}

function mouse(on: EventTarget, type: string, x: number): void {
  act(() => {
    on.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }))
  })
}

/** Selects the rows at `places`, drags the one at `from` onto the tab, and answers what the drop was handed and the ghost's count. */
function drag(rows: Row[], places: string[], from: string): { dragged: DraggedRows; count: number } {
  lay(rows)
  for (const place of places) mocks.selected.add(place)
  const containerRef = { current: pane }
  const { result } = renderHook(() => useOutlinerDnD({ containerRef, hoistedBlockId: PAGE }))
  mouse(present(elements.get(from)?.querySelector('.outline-item-bullet')), 'mousedown', 0)
  mouse(window, 'mousemove', 40)
  const count = result.current.ghostCount
  mouse(window, 'mouseup', 40)
  return { dragged: present(mocks.dropOnTab.mock.calls[0])[0], count }
}

// Tent holds Pegs, which holds Mallet; Stove stands after Tent.
const MALLET: Row = { place: 'p-mallet', block: 'mallet' }
const PEGS: Row = { place: 'p-pegs', block: 'pegs', under: [MALLET] }
const TENT: Row = { place: 'p-tent', block: 'tent', under: [PEGS] }
const STOVE: Row = { place: 'p-stove', block: 'stove' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.dropOnTab.mockResolvedValue()
  mocks.selected.clear()
  elements.clear()
  model = new RowsModel()
  mocks.outliner.rows = model
  pane = document.createElement('div')
  document.body.append(pane)
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  document.body.className = ''
})

describe('a drag of a selection', () => {
  it('carries a row and leaves the row under it where it is, under it', () => {
    const { dragged, count } = drag([TENT, STOVE], ['p-tent', 'p-pegs'], 'p-tent')
    expect(dragged.placementIds).toEqual(['p-tent'])
    expect(dragged.draggedBlockIds).toEqual(['tent'])
    expect(dragged.startParentBlockIds).toEqual([PAGE])
    expect(count).toBe(1)
  })

  it('carries the same from the bullet of the row underneath', () => {
    const { dragged } = drag([TENT, STOVE], ['p-tent', 'p-pegs'], 'p-pegs')
    expect(dragged.placementIds).toEqual(['p-tent'])
  })

  it('leaves a grandchild under a selected row when the row between is not selected', () => {
    const { dragged } = drag([TENT, STOVE], ['p-tent', 'p-mallet'], 'p-mallet')
    expect(dragged.placementIds).toEqual(['p-tent'])
  })

  it('keeps the order of the rows that move on their own', () => {
    const { dragged, count } = drag([TENT, STOVE], ['p-stove', 'p-pegs', 'p-tent'], 'p-stove')
    expect(dragged.placementIds).toEqual(['p-tent', 'p-stove'])
    expect(count).toBe(2)
  })

  it('carries a node’s other place on its own while the place under a selected row rides along', () => {
    const again: Row = { place: 'p-pegs-again', block: 'pegs' }
    const { dragged } = drag([TENT, { ...STOVE, under: [again] }], ['p-tent', 'p-pegs', 'p-pegs-again'], 'p-tent')
    expect(dragged.placementIds).toEqual(['p-tent', 'p-pegs-again'])
    expect(dragged.startParentBlockIds).toEqual([PAGE, 'stove'])
  })

  it('carries a selected row the window leaves out', () => {
    const rope: Row = { place: 'p-rope', block: 'rope', unmounted: true }
    const { dragged } = drag([STOVE, rope], ['p-stove', 'p-rope'], 'p-stove')
    expect(dragged.placementIds).toEqual(['p-stove', 'p-rope'])
  })

  it('dims the selected rows that ride along as well', () => {
    lay([TENT, STOVE])
    for (const place of ['p-tent', 'p-pegs']) mocks.selected.add(place)
    const containerRef = { current: pane }
    renderHook(() => useOutlinerDnD({ containerRef, hoistedBlockId: PAGE }))
    mouse(present(elements.get('p-tent')?.querySelector('.outline-item-bullet')), 'mousedown', 0)
    mouse(window, 'mousemove', 40)
    const dimmed = [...pane.querySelectorAll<HTMLElement>('.is-drag-source')].map((r) => r.dataset.rowKey)
    expect(dimmed).toEqual(['p-tent', 'p-pegs'])
    mouse(window, 'mouseup', 40)
    expect(pane.querySelector('.is-drag-source')).toBeNull()
  })
})

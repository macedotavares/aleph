// A drag that starts at a shared node's home, under the Shared node, as Network's rows do
// (docs/plans/network-1-people.md, 1b.2): the drop places the node and moves nothing, and Network's own
// list takes no drop. The pane holds a real model of its rows, and jsdom lays nothing out, so the boxes
// are stood in. Every name is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { HOME_BLOCK_ID, present } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { currentToast, dismissToast } from '../../lib/toast.js'
import { RANK, RowsModel, type RowFacts } from '../../lib/visible-rows.js'
import { useOutlinerDnD } from './useOutlinerDnD.js'
import type * as DropClones from '../../hooks/useDropClones.js'

const mocks = vi.hoisted(() => ({
  dropClones: vi.fn(),
  placeAgain: null as ReturnType<typeof DropClones.useDropClones> | null,
  selected: new Set<string>(),
  createPlacement: vi.fn(),
  getChildren: vi.fn(),
  recordMovePlacement: vi.fn(),
  getBlock: vi.fn(),
  bump: vi.fn(),
  clear: vi.fn(),
  cycle: vi.fn(() => Promise.resolve(false)),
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
  useCollapseContext: () => ({ isCollapsed: () => true, toggleCollapsed: () => {}, ensureExpanded: () => {} }),
}))
// The drop's own placing runs, against the stood-in data service, behind a spy that records what it was asked for.
vi.mock('../../hooks/useDropClones.js', async (importOriginal) => {
  mocks.placeAgain = (await importOriginal<typeof DropClones>()).useDropClones()
  return { useDropClones: () => mocks.dropClones }
})
vi.mock('../../hooks/drop-cycle.js', () => ({ wouldCreateCycle: mocks.cycle }))
vi.mock('../../services/outline-edit.js', () => ({ editAtKey: () => false }))
vi.mock('../../services/history/index.js', () => ({
  flushTextEdit: () => {},
  historyStore: { batch: (_label: string, run: () => unknown) => Promise.resolve(run()) },
  recordMovePlacement: mocks.recordMovePlacement,
  recordReifyPlacementToWrapper: vi.fn(),
}))
vi.mock('../../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: mocks.getBlock,
    getChildren: mocks.getChildren,
    childPlaces: () => Promise.resolve([]),
    createPlacement: mocks.createPlacement,
    isClonePlacement: () => Promise.resolve(false),
  },
}))

const TRIP = 'trip-plan'
const FERRY = 'ferry-times'
const RECIPES = 'recipes-to-try'
const SOUPS = 'soups'

/** A row's element, its bullet at `left` and its box `top` down the pane. */
function rowElement(blockId: string, parentId: string, { left = 0, top = 0, collapsed = false } = {}): HTMLElement {
  const row = document.createElement('div')
  row.className = 'outline-item-row'
  Object.assign(row.dataset, { rowBlockId: blockId, rowKey: `place-${blockId}`, placementId: `place-${blockId}`, parentBlockId: parentId })
  const bullet = document.createElement('span')
  bullet.className = 'outline-item-bullet'
  if (collapsed) bullet.dataset.collapsed = ''
  row.getBoundingClientRect = () => new DOMRect(left, top, 400, 20)
  bullet.getBoundingClientRect = () => new DOMRect(left, top, 20, 20)
  row.append(bullet)
  return row
}

/** Puts `row` in the pane's model, as the one row of the list under its parent. */
function register(model: RowsModel, row: HTMLElement, notTreePosition = false): void {
  const { rowBlockId = '', rowKey = '', parentBlockId = '' } = row.dataset
  const facts: RowFacts = {
    key: rowKey,
    blockId: rowBlockId,
    placementId: rowKey,
    collapseKey: null,
    parentBlockId,
    propertyValueId: null,
    propertyId: null,
    libraryEntry: false,
    notTreePosition,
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
  model.setList(model.newId(), null, [RANK.children], [rowKey])
  model.setEntry(model.newId(), null, rowKey, row, facts)
}

let pane: HTMLDivElement
let model: RowsModel

beforeEach(() => {
  vi.clearAllMocks()
  mocks.dropClones.mockImplementation(present(mocks.placeAgain))
  mocks.createPlacement.mockResolvedValue({ id: 'made' })
  mocks.getChildren.mockResolvedValue([])
  mocks.selected.clear()
  mocks.getBlock.mockResolvedValue({ content: 'Soups' })
  model = new RowsModel()
  mocks.outliner.rows = model
  pane = document.createElement('div')
  pane.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  document.body.append(pane)
  document.elementFromPoint = () => null
})
afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  document.body.className = ''
  const toast = currentToast()
  if (toast !== null) dismissToast(toast.id)
})

/** A row of Network's, in a pane of its own beside `pane`. */
function networkRow(): HTMLElement {
  const row = rowElement(TRIP, SHARED_BLOCK_ID)
  document.body.append(row)
  return row
}

function mouse(on: EventTarget, type: string, x: number, y: number, altKey = false): void {
  act(() => {
    on.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, altKey }))
  })
}

/** A press on the row's bullet and two moves to (x, y): the first starts the drag. */
function dragTo(row: HTMLElement, x: number, y: number): void {
  mouse(present(row.querySelector('.outline-item-bullet')), 'mousedown', 0, 0)
  mouse(window, 'mousemove', x, y)
  mouse(window, 'mousemove', x, y)
}

const letGo = async (x: number, y: number): Promise<void> => {
  mouse(window, 'mouseup', x, y)
  // The drop's writes run after the release.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

/** The hook over `pane`, its ref the same at every render, as a component's is: a new one would take the listeners off mid-drag. */
function mount(page: string) {
  const containerRef = { current: pane }
  return renderHook(() => useOutlinerDnD({ containerRef, hoistedBlockId: page }))
}
const copyCursor = (): boolean => document.body.classList.contains('outliner-dnd-copy')

describe('a drag from a shared node’s home', () => {
  it('is a clone drag: the copy cursor shows, and the drop places the node and moves nothing', async () => {
    mount(RECIPES)
    dragTo(networkRow(), 300, 300)
    expect(copyCursor()).toBe(true)
    await letGo(300, 300)
    expect(mocks.dropClones).toHaveBeenCalledWith([TRIP], expect.objectContaining({ newParentId: RECIPES }))
    expect(mocks.recordMovePlacement).not.toHaveBeenCalled()
    expect(currentToast()).toBeNull()
  })

  it('says Placed in Soups after a drop into the folded Soups', async () => {
    const soups = rowElement(SOUPS, RECIPES, { left: 40, top: 100, collapsed: true })
    pane.append(soups)
    register(model, soups)
    mount(RECIPES)
    dragTo(networkRow(), 70, 115)
    await letGo(70, 115)
    expect(mocks.dropClones).toHaveBeenCalledWith([TRIP], expect.objectContaining({ newParentId: SOUPS, intoCollapsed: true }))
    expect(currentToast()?.text).toBe('Placed in Soups')
  })

  it('finds no drop over Network’s own list, where the drop changes nothing', async () => {
    const row = rowElement(TRIP, SHARED_BLOCK_ID)
    row.dataset.notTreePosition = 'true'
    pane.append(row)
    register(model, row, true)
    const { result } = mount(SHARED_BLOCK_ID)
    dragTo(row, 300, 300)
    expect(result.current.active).toBe(true)
    expect(result.current.target).toBeNull()
    await letGo(300, 300)
    expect(mocks.dropClones).not.toHaveBeenCalled()
    expect(mocks.recordMovePlacement).not.toHaveBeenCalled()
  })

  it('of a selection holding the home row carries that node alone, and moves nothing', async () => {
    const home = rowElement(TRIP, SHARED_BLOCK_ID)
    const under = rowElement(FERRY, TRIP, { top: 20 })
    pane.append(home, under)
    register(model, home)
    register(model, under)
    mocks.selected.add(`place-${TRIP}`).add(`place-${FERRY}`)
    mount(RECIPES)
    dragTo(home, 300, 300)
    expect(copyCursor()).toBe(true)
    await letGo(300, 300)
    expect(mocks.dropClones).toHaveBeenCalledWith([TRIP], expect.anything())
    expect(mocks.recordMovePlacement).not.toHaveBeenCalled()
  })

  it('says Recipes to try already has that node, and writes nothing', async () => {
    mocks.getChildren.mockResolvedValue([{ block: { id: TRIP }, placement: { id: 'held' } }])
    mocks.getBlock.mockResolvedValue({ content: 'Recipes to try' })
    mount(RECIPES)
    dragTo(networkRow(), 300, 300)
    await letGo(300, 300)
    expect(mocks.createPlacement).not.toHaveBeenCalled()
    expect(currentToast()?.text).toBe('Recipes to try already has that node.')
  })

  it('says why a place was refused', async () => {
    mocks.createPlacement.mockRejectedValue(new Error('A shared node takes no other row.'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    mount(RECIPES)
    dragTo(networkRow(), 300, 300)
    await letGo(300, 300)
    expect(currentToast()).toMatchObject({ text: 'A shared node takes no other row.', failed: true })
    logged.mockRestore()
  })

  it('says that a node can’t go inside itself', async () => {
    mocks.cycle.mockResolvedValueOnce(true)
    mount(RECIPES)
    dragTo(networkRow(), 300, 300)
    await letGo(300, 300)
    expect(mocks.createPlacement).not.toHaveBeenCalled()
    expect(currentToast()).toMatchObject({ text: 'A node can’t go inside itself.', failed: true })
  })

  it('says nothing of an Option-drag of the person’s own row that places nothing', async () => {
    mocks.getChildren.mockResolvedValue([{ block: { id: TRIP }, placement: { id: 'held' } }])
    const row = rowElement(TRIP, HOME_BLOCK_ID)
    document.body.append(row)
    mount(RECIPES)
    dragTo(row, 300, 300)
    mouse(window, 'mouseup', 300, 300, true)
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(mocks.dropClones).toHaveBeenCalled()
    expect(currentToast()).toBeNull()
  })

  it('leaves a drag of any other row a move, with no copy cursor', () => {
    const row = rowElement(TRIP, HOME_BLOCK_ID)
    document.body.append(row)
    mount(RECIPES)
    dragTo(row, 300, 300)
    expect(copyCursor()).toBe(false)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
  })
})

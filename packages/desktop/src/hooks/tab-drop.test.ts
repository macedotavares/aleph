import { afterEach, describe, expect, it, vi } from 'vitest'
import { HOME_BLOCK_ID } from '@aleph/shared'
import { currentToast, dismissToast } from '../lib/toast.js'
import { dropOnTab, tabDropWords } from './tab-drop.js'

const mocks = vi.hoisted(() => ({
  getChildUnder: vi.fn(),
  createPlacement: vi.fn(),
  recordMovePlacement: vi.fn(),
}))
vi.mock('../contexts/OutlinerContext.js', () => ({ ROW_WANTED_EVENT: 'row-wanted' }))
vi.mock('../services/history/index.js', () => ({
  flushTextEdit: () => {},
  historyStore: { batch: (_label: string, run: () => Promise<void>) => run() },
  recordMovePlacement: mocks.recordMovePlacement,
}))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: { getChildUnder: mocks.getChildUnder, createPlacement: mocks.createPlacement, getChildren: () => Promise.resolve([]) },
}))

afterEach(() => {
  vi.clearAllMocks()
  const toast = currentToast()
  if (toast !== null) dismissToast(toast.id)
})

describe('the toast after rows dropped on a tab', () => {
  it('names the page, with a count from the second node on', () => {
    expect(tabDropWords('Trip plans', 1, 0, false)).toBe('Moved to Trip plans')
    expect(tabDropWords('Trip plans', 3, 0, false)).toBe('Moved 3 nodes to Trip plans')
    expect(tabDropWords('Trip plans', 1, 0, true)).toBe('Placed in Trip plans')
    expect(tabDropWords('Trip plans', 2, 0, true)).toBe('Placed 2 nodes in Trip plans')
  })

  it('says which the page had already', () => {
    expect(tabDropWords('Trip plans', 0, 1, false)).toBe('Trip plans already has that node.')
    expect(tabDropWords('Trip plans', 0, 2, false)).toBe('Trip plans already has those nodes.')
    expect(tabDropWords('Trip plans', 2, 1, false)).toBe('Moved 2 nodes to Trip plans. 1 was there already.')
  })
})

describe('a drop on a tab that the main process refuses in no words of its own', () => {
  const TRIP = 'trip-plan'
  const drag = { draggedBlockIds: [TRIP], placementIds: ['place-trip'], startParentBlockIds: [HOME_BLOCK_ID] }
  const target = { kind: 'tab' as const, tabId: 'tab-recipes', parentId: 'recipes-to-try', pageName: 'Recipes to try', invalid: false as const }
  const deps = { bump: () => {}, withoutBlur: (write: () => Promise<void>) => write(), openNode: () => {} }

  it('says a placing drop couldn’t place the node there', async () => {
    mocks.getChildUnder.mockResolvedValue(null)
    mocks.createPlacement.mockRejectedValue({ code: 'refused' })
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await dropOnTab(drag, target, true, deps)
    expect(currentToast()).toMatchObject({ text: 'Aleph couldn’t place that node there.', failed: true })
    logged.mockRestore()
  })

  it('says a move couldn’t move the node', async () => {
    mocks.getChildUnder.mockImplementation((parent: string) => Promise.resolve(parent === HOME_BLOCK_ID ? { placement: { position: 'a0' } } : null))
    mocks.recordMovePlacement.mockRejectedValue({ code: 'refused' })
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await dropOnTab(drag, target, false, deps)
    expect(currentToast()).toMatchObject({ text: 'Aleph couldn’t move that node.', failed: true })
    logged.mockRestore()
  })
})

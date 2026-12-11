// A hoisted title's done count (O8, #1404): a list's tasks as the main process counts them,
// and a search node's results' tasks, as its row counts them.

import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { BlockWithPlacement, SearchQuery } from '@aleph/shared'
import { DataVersionProvider, useDataVersion } from '../contexts/DataVersion.js'
import { OutlinerProvider } from '../contexts/OutlinerContext.js'
import { localDataService } from '../services/local-data-service.js'
import { mockedMethod } from '../../test-support/mocked-method.js'
import { useListTasks } from './useListTasks.js'

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: vi.fn(),
    getListCounts: vi.fn(),
    getSearchQuery: vi.fn(),
    executeSearchQuery: vi.fn(async () => []),
    getBlockRow: vi.fn(async () => null),
  },
}))

const QUERY: SearchQuery = { filter: { kind: 'all', children: [{ kind: 'task', state: 'todo' }] } }

const result = (id: string, task?: 'todo' | 'done'): BlockWithPlacement => ({
  block: { id, content: id, type: null, kind: null, createdAt: 0, updatedAt: 0, ...(task === undefined ? {} : { task }) },
  placement: { id: `p-${id}`, blockId: id, parentId: null, position: id, createdAt: 0 },
  placementCount: 1,
  referenceCount: 0,
})

const wrapper = ({ children }: { children: ReactNode }) => <DataVersionProvider>{children}</DataVersionProvider>

describe('useListTasks', () => {
  it('counts a list from the main process, as its rows are held', async () => {
    mockedMethod(localDataService, 'getBlock').mockResolvedValue({ id: 'page-1', content: 'Page', type: null, kind: null, createdAt: 0, updatedAt: 0 })
    mockedMethod(localDataService, 'getListCounts').mockResolvedValue({ 'page-1': { children: 3, tasks: { done: 1, total: 2 } } })
    const { result: count } = renderHook(() => useListTasks('page-1'), { wrapper })
    await waitFor(() => {
      expect(count.current).toEqual({ done: 1, total: 2 })
    })
  })

  it("counts a search node's results, not the rows stored under it", async () => {
    mockedMethod(localDataService, 'getBlock').mockResolvedValue({ id: 'search-9', content: 'Tasks', type: null, kind: 'search', createdAt: 0, updatedAt: 0 })
    mockedMethod(localDataService, 'getListCounts').mockResolvedValue({ 'search-9': { children: 2, tasks: { done: 1, total: 2 } } })
    mockedMethod(localDataService, 'getSearchQuery').mockResolvedValue(QUERY)
    mockedMethod(localDataService, 'executeSearchQuery').mockResolvedValue([result('a', 'todo'), result('b', 'todo'), result('c', 'done'), result('d')])
    const { result: count } = renderHook(() => useListTasks('search-9'), { wrapper })
    await waitFor(() => {
      expect(count.current).toEqual({ done: 1, total: 3 })
    })
  })

  it('keeps counting a result ticked on the page while the page holds it', async () => {
    // The page is the outliner's container; the hand works inside it.
    const page = document.createElement('div')
    const field = document.createElement('input')
    page.append(field)
    document.body.append(page)
    field.focus()
    const containerRef = { current: page }
    const held = ({ children }: { children: ReactNode }) => (
      <DataVersionProvider>
        <OutlinerProvider containerRef={containerRef}>{children}</OutlinerProvider>
      </DataVersionProvider>
    )
    mockedMethod(localDataService, 'getBlock').mockResolvedValue({
      id: 'search-held',
      content: 'Open tasks',
      type: null,
      kind: 'search',
      createdAt: 0,
      updatedAt: 0,
    })
    mockedMethod(localDataService, 'getListCounts').mockResolvedValue({})
    mockedMethod(localDataService, 'getSearchQuery').mockResolvedValue(QUERY)
    mockedMethod(localDataService, 'executeSearchQuery').mockResolvedValueOnce([result('a', 'todo'), result('b', 'todo'), result('c', 'todo')])
    const { result: hook } = renderHook(() => ({ count: useListTasks('search-held'), bump: useDataVersion().bump }), { wrapper: held })
    await waitFor(() => {
      expect(hook.current.count).toEqual({ done: 0, total: 3 })
    })
    // Ticked on the page: it stops matching, and the page keeps it where it was.
    mockedMethod(localDataService, 'executeSearchQuery').mockResolvedValueOnce([result('a', 'todo'), result('c', 'todo')])
    mockedMethod(localDataService, 'getBlockRow').mockResolvedValueOnce(result('b', 'done'))
    act(() => {
      hook.current.bump(['search:search-held'])
    })
    await waitFor(() => {
      expect(hook.current.count).toEqual({ done: 1, total: 3 })
    })
    page.remove()
  })
})

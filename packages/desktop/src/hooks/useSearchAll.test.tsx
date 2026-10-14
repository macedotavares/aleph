// Cmd+F's one list (docs/plans/s3-search-box.md): asked once the typing
// pauses, and a slower answer never replaces a newer one.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useSearchAll } from './useSearchAll.js'

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { searchAll: vi.fn() },
}))

const search = vi.mocked(localDataService.searchAll)
const row = (id: string) => ({ block: { id } }) as unknown as BlockWithPlacement

beforeEach(() => search.mockReset())

describe('useSearchAll', () => {
  it('is waiting from the first render of a query until its answer', async () => {
    search.mockResolvedValue([row('x')])
    const { result } = renderHook(() => useSearchAll('tired'))
    expect(result.current.pending).toBe(true)
    await waitFor(() => expect(result.current).toEqual({ results: [row('x')], pending: false }))
  })

  it('asks nothing for an empty box', async () => {
    const { result } = renderHook(() => useSearchAll('  '))
    await new Promise((r) => setTimeout(r, 200))
    expect(search).not.toHaveBeenCalled()
    expect(result.current).toEqual({ results: [], pending: false })
  })

  it('asks once the typing pauses', async () => {
    search.mockResolvedValue([row('x')])
    const { result, rerender } = renderHook(({ q }) => useSearchAll(q), { initialProps: { q: 'tir' } })
    rerender({ q: 'tire' })
    rerender({ q: 'tired' })
    await waitFor(() => expect(result.current.results).toEqual([row('x')]))
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('tired', 10)
  })

  it('drops an answer to a query that has changed since', async () => {
    let answerOld: (rows: BlockWithPlacement[]) => void = () => {}
    search.mockImplementationOnce(() => new Promise((r) => { answerOld = r }))
    search.mockResolvedValueOnce([row('new')])
    const { result, rerender } = renderHook(({ q }) => useSearchAll(q), { initialProps: { q: 'old query' } })
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1))
    rerender({ q: 'new query' })
    await waitFor(() => expect(result.current.results).toEqual([row('new')]))
    answerOld([row('old')])
    await new Promise((r) => setTimeout(r, 20))
    expect(result.current.results).toEqual([row('new')])
  })
})

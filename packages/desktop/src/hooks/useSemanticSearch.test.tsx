// Cmd+F's By meaning (docs/plans/s3-search-box.md): nothing runs under three
// characters, the model runs once the typing pauses, and a slower answer
// never replaces a newer one.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useSemanticSearch } from './useSemanticSearch.js'

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { semanticSearch: vi.fn(), semanticStatus: vi.fn() },
}))

const search = vi.mocked(localDataService.semanticSearch)
const row = (id: string) => ({ block: { id } }) as unknown as BlockWithPlacement

beforeEach(() => search.mockReset())

describe('useSemanticSearch', () => {
  it('asks nothing under three characters', async () => {
    const { result } = renderHook(() => useSemanticSearch('ab', []))
    await new Promise((r) => setTimeout(r, 350))
    expect(search).not.toHaveBeenCalled()
    expect(result.current).toEqual({ results: [], pending: false })
  })

  it('asks once the typing pauses, with what Matches lists', async () => {
    search.mockResolvedValue([row('x')])
    const { result, rerender } = renderHook(({ q }) => useSemanticSearch(q, ['m1']), { initialProps: { q: 'tir' } })
    rerender({ q: 'tire' })
    rerender({ q: 'tired' })
    await waitFor(() => expect(result.current.results).toEqual([row('x')]))
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('tired', 8, ['m1'])
  })

  it('drops an answer to a query that has changed since', async () => {
    let answerOld: (rows: BlockWithPlacement[]) => void = () => {}
    search.mockImplementationOnce(() => new Promise((r) => { answerOld = r }))
    search.mockResolvedValueOnce([row('new')])
    const { result, rerender } = renderHook(({ q }) => useSemanticSearch(q, []), { initialProps: { q: 'old query' } })
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1))
    rerender({ q: 'new query' })
    await waitFor(() => expect(result.current.results).toEqual([row('new')]))
    answerOld([row('old')])
    await new Promise((r) => setTimeout(r, 20))
    expect(result.current.results).toEqual([row('new')])
  })
})

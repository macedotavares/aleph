// A row's tags, when their read fails (backlog #1369): the failure is logged
// with the block it was reading, and the tags stay not loaded. That is the
// guard on a row's blur (useRowPointer): a row whose tags are unknown skips
// its cleanup, so it is never trashed as an empty row it may not be.

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { useTags } from './useTags.js'

const { getTags } = vi.hoisted(() => ({ getTags: vi.fn<(blockId: string) => Promise<Array<{ tag: string }>>>() }))

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { getBlockTags: getTags, addTag: vi.fn(), removeTag: vi.fn() },
}))

const wrapper = ({ children }: { children: ReactNode }) => <DataVersionProvider>{children}</DataVersionProvider>

let logged: MockInstance
beforeEach(() => {
  getTags.mockReset()
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe('useTags, when its read fails', () => {
  it('logs the block it was reading, and its tags stay not loaded', async () => {
    getTags.mockRejectedValue(new Error('no answer'))
    const { result } = renderHook(() => useTags('row-1'), { wrapper })
    await waitFor(() => {
      expect(logged).toHaveBeenCalledWith('[tags] reading the tags of row-1 failed', expect.any(Error))
    })
    expect(result.current.tagsLoaded).toBe(false)
    expect(result.current.tags).toEqual([])
  })

  it('loads them when the read answers', async () => {
    getTags.mockResolvedValue([{ tag: 'book' }])
    const { result } = renderHook(() => useTags('row-1'), { wrapper })
    await waitFor(() => {
      expect(result.current.tagsLoaded).toBe(true)
    })
    expect(result.current.tags).toEqual(['book'])
    expect(logged).not.toHaveBeenCalled()
  })
})

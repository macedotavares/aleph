// Each tag's fields, when their read fails (backlog #1369): the failure is
// logged with the tags it was reading, the hook stops counting as loading
// (which lets the window's shown-check compare what it shows again), and it
// keeps the fields it showed, as PropertyDefinitionsContext keeps its map.

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { useTagSchemas } from './useTagSchemas.js'

const { getSchema } = vi.hoisted(() => ({ getSchema: vi.fn<(tag: string) => Promise<Array<{ propertyId: string }>>>() }))

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { getTagSchema: getSchema, getTagFieldIds: vi.fn() },
}))

const wrapper = ({ children }: { children: ReactNode }) => <DataVersionProvider>{children}</DataVersionProvider>

let logged: MockInstance
beforeEach(() => {
  getSchema.mockReset()
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe('useTagSchemas, when its read fails', () => {
  it('logs the tags it was reading and stops loading', async () => {
    getSchema.mockRejectedValue(new Error('no answer'))
    const { result } = renderHook(() => useTagSchemas(['book']), { wrapper })
    await waitFor(() => {
      expect(logged).toHaveBeenCalledWith('[fields] reading the fields of the tags ["book"] failed', expect.any(Error))
    })
    expect(result.current.loading).toBe(false)
  })

  it('keeps the fields it showed', async () => {
    getSchema.mockResolvedValueOnce([{ propertyId: 'author' }])
    const { result, rerender } = renderHook((props: { tags: string[] }) => useTagSchemas(props.tags), {
      wrapper,
      initialProps: { tags: ['book'] },
    })
    await waitFor(() => {
      expect(result.current.schemas.get('book')).toEqual(new Set(['author']))
    })
    getSchema.mockRejectedValue(new Error('no answer'))
    rerender({ tags: ['book', 'film'] })
    await waitFor(() => {
      expect(logged).toHaveBeenCalled()
    })
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    expect(result.current.schemas.get('book')).toEqual(new Set(['author']))
  })
})

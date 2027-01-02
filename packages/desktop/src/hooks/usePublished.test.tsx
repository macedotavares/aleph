import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PublishedView } from '@aleph/shared'
import { refreshPublished } from '../services/published-data-service.js'
import { publishedCalls, usePublishedState, usePublishedView } from './usePublished.js'

// One row's answer from the publishing view (docs/plans/n4-publish.md, step
// 11): the row renders again only when its own answer moves.

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('usePublishedView', () => {
  it('holds the view the main process answered, asked for through the calls', async () => {
    const view: PublishedView = {
      on: true,
      defaultInstance: 'instance.test',
      accounts: [],
      name: 'Ana Lima',
      changed: [],
      takenDown: [],
      left: 0,
      progress: null,
      operates: [],
    }
    vi.stubGlobal('aleph', { publishedState: () => Promise.resolve(view), onPublishedChanged: () => () => {} })
    const hook = renderHook(() => usePublishedView())
    await act(() => publishedCalls.state())
    expect(hook.result.current).toEqual(view)
  })
})

describe('usePublishedState', () => {
  it('answers none, in step or changed, and renders again only when its own answer moves', async () => {
    let view: PublishedView = {
      on: true,
      defaultInstance: 'instance.test',
      accounts: [],
      name: null,
      changed: [],
      takenDown: [],
      left: 0,
      progress: null,
      operates: [],
    }
    vi.stubGlobal('aleph', { publishedState: () => Promise.resolve(view), onPublishedChanged: () => () => {} })
    let renders = 0
    const unmarked = renderHook(() => usePublishedState('a', undefined))
    const row = renderHook(() => {
      renders += 1
      return usePublishedState('a', 'instance.test')
    })
    await act(() => refreshPublished())
    expect(unmarked.result.current).toBe('none')
    expect(row.result.current).toBe('in-step')
    const settled = renders
    view = { ...view, changed: ['b'] }
    await act(() => refreshPublished())
    expect(renders).toBe(settled)
    view = { ...view, changed: ['a', 'b'] }
    await act(() => refreshPublished())
    expect(row.result.current).toBe('changed')
    expect(unmarked.result.current).toBe('none')
  })
})

// What a page has open comes back with the page: a state remembered under a
// key is where it was left when a component with that key mounts again.

import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRememberedState } from './useRememberedState.js'

describe('useRememberedState', () => {
  it('starts a remount where the last mount left off', () => {
    const first = renderHook(() => useRememberedState('test:panel', false))
    expect(first.result.current[0]).toBe(false)
    act(() => {
      first.result.current[1](true)
    })
    first.unmount()
    const again = renderHook(() => useRememberedState('test:panel', false))
    expect(again.result.current[0]).toBe(true)
  })

  it('takes the new key’s state when the key changes, and keeps each apart', () => {
    const { result, rerender } = renderHook(({ k }) => useRememberedState(k, 0), { initialProps: { k: 'test:a' } })
    act(() => {
      result.current[1](5)
    })
    rerender({ k: 'test:b' })
    expect(result.current[0]).toBe(0)
    act(() => {
      result.current[1]((n) => n + 2)
    })
    rerender({ k: 'test:a' })
    expect(result.current[0]).toBe(5)
    rerender({ k: 'test:b' })
    expect(result.current[0]).toBe(2)
  })

  it('remembers nothing under a null key', () => {
    const first = renderHook(() => useRememberedState<number>(null, 1))
    act(() => {
      first.result.current[1](9)
    })
    first.unmount()
    expect(renderHook(() => useRememberedState<number>(null, 1)).result.current[0]).toBe(1)
  })
})

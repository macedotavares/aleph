import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { useChromeInert, useWritingMode, useWritingModeState, WritingModeProvider } from './WritingModeContext.js'

describe('WritingModeContext', () => {
  it('is out of the mode where no provider stands, and its chrome takes no inert', () => {
    const { result } = renderHook(() => ({ mode: useWritingMode(), inert: useChromeInert() }))
    expect(result.current.mode.on).toBe(false)
    expect(result.current.inert).toEqual({})
  })

  it('goes in and out with the window state, and the chrome is inert while it is gone', () => {
    const state = renderHook(() => useWritingModeState())
    const wrapper = ({ children }: { children: ReactNode }) => createElement(WritingModeProvider, { value: state.result.current }, children)
    const view = renderHook(() => useChromeInert(), { wrapper })
    expect(view.result.current).toEqual({})
    act(() => {
      state.result.current.set(true)
    })
    expect(state.result.current.on).toBe(true)
    view.rerender()
    expect(view.result.current).toEqual({ inert: '' })
    act(() => {
      state.result.current.set(false)
    })
    expect(state.result.current.on).toBe(false)
  })
})

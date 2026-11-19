// Cmd+K offers every theme but the one Aleph is on, after you set it in
// Settings too (your Inbox of 2026-11-18): each holder of the preference in
// a window takes a change one of them makes.

import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('../lib/ipc.js', () => ({
  beginTheme: vi.fn(async () => ({ scheme: 'light', material: false })),
  onThemeChanged: vi.fn(() => () => {}),
  setNativeTheme: vi.fn(async () => {}),
}))

const { useTheme } = await import('./useTheme.js')

describe('the theme in one window', () => {
  it('reaches every holder when one of them sets it', () => {
    const settings = renderHook(() => useTheme())
    const palette = renderHook(() => useTheme())
    act(() => settings.result.current.setPreference('dark'))
    expect(palette.result.current.preference).toBe('dark')
    act(() => palette.result.current.setPreference('light'))
    expect(settings.result.current.preference).toBe('light')
  })
})

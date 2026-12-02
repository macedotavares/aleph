// The toast's status line (design-system D103, D145; EA15d part 3): its bar
// along the lower edge while it holds one, an end that leaves at once, and a
// failure that holds 8 s before it leaves.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { clearStatus, currentToast, dismissToast, showStatus, TOAST_FAILURE_HOLD_MS } from '../lib/toast.js'
import { ToastLayer } from './ToastLayer.js'

const pill = (): HTMLElement | null => document.querySelector('.toast')

describe('ToastLayer, a status line', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    const left = currentToast()
    act(() => {
      if (left !== null) dismissToast(left.id)
    })
    vi.useRealTimers()
  })

  it('draws the bar along its edge while the status holds one, and leaves at once when its work ends', () => {
    render(<ToastLayer />)
    act(() => {
      showStatus('Adding 10 of 60 nodes…')
    })
    expect(pill()?.querySelector('.progress-bar')).toBeNull()
    act(() => {
      showStatus('Adding 30 of 60 nodes…', { done: 30, total: 60 })
    })
    const bar = pill()?.querySelector('.progress-bar.progress-bar--thin.toast-progress')
    expect(bar?.getAttribute('aria-valuenow')).toBe('30')
    expect(bar?.getAttribute('aria-label')).toBe('Adding 30 of 60 nodes…')
    act(() => {
      clearStatus('Added 60 nodes')
    })
    expect(pill()?.textContent).toBe('Added 60 nodes')
    expect(pill()?.querySelector('.progress-bar')).toBeNull()
    expect(pill()?.classList.contains('is-leaving')).toBe(true)
  })

  it('holds a failure 8 s, wrapped where it must, then leaves', () => {
    render(<ToastLayer />)
    act(() => {
      showStatus('Removing the tag from 300 of 5,110 nodes…', { done: 300, total: 5110 })
    })
    act(() => {
      clearStatus('Couldn’t remove the tag from 5,110 nodes. Nothing changed. If it happens again, quit Aleph and open it again.', true)
    })
    expect(pill()?.classList.contains('toast--failed')).toBe(true)
    expect(pill()?.classList.contains('toast--status')).toBe(false)
    expect(pill()?.querySelector('.progress-bar')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(TOAST_FAILURE_HOLD_MS - 1)
    })
    expect(pill()?.classList.contains('is-leaving')).toBe(false)
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(pill()?.classList.contains('is-leaving')).toBe(true)
  })
})

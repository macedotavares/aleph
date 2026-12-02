// The toast's status line (design-system D103, D145; EA15d part 3): its bar
// along the lower edge while it holds one, an end that leaves at once, and a
// failure that holds 8 s before it leaves.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render } from '@testing-library/react'
import { clearStatus, currentToast, dismissToast, showStatus, TOAST_FAILURE_HOLD_MS, TOAST_HOLD_MS } from '../lib/toast.js'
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
      clearStatus('Couldn’t remove the tag from 5,110 nodes. Nothing changed. If it happens again, quit Aleph and open it again.', 'failed')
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

  // EA15d part 4 (§4.2): a large write's Cancel.
  it('carries Cancel at the asking width and asks nothing: another key or a press elsewhere leaves it, a press runs it and the line holds on', () => {
    render(<ToastLayer />)
    const run = vi.fn()
    act(() => {
      showStatus('Removing the tag from 30 of 400 nodes…', undefined, [{ label: 'Cancel', keys: 'Escape', run }])
    })
    expect(pill()?.classList.contains('toast--asks')).toBe(true)
    expect(pill()?.classList.contains('toast--status')).toBe(true)
    const button = pill()?.querySelector<HTMLButtonElement>('.toast-action')
    expect(button?.textContent).toContain('Cancel')
    expect(button?.querySelector('.toast-action-keys')).not.toBeNull()
    act(() => {
      fireEvent.keyDown(window, { key: 'a' })
      fireEvent.pointerDown(document.body)
    })
    expect(pill()?.classList.contains('is-leaving')).toBe(false)
    expect(run).not.toHaveBeenCalled()
    act(() => {
      button?.click()
    })
    expect(run).toHaveBeenCalledTimes(1)
    expect(pill()?.classList.contains('is-leaving')).toBe(false)
  })

  it('fades a Cancel that has left, keeping its place, and takes no press on it', () => {
    render(<ToastLayer />)
    const run = vi.fn()
    act(() => {
      showStatus('Removing the tag from 400 of 400 nodes…', undefined, [{ label: 'Cancel', keys: 'Escape', run, gone: true }])
    })
    const button = pill()?.querySelector<HTMLButtonElement>('.toast-action')
    expect(button?.classList.contains('is-gone')).toBe(true)
    expect(button?.getAttribute('aria-hidden')).toBe('true')
    act(() => {
      button?.click()
    })
    expect(run).not.toHaveBeenCalled()
  })

  it('holds a cancelled line 3 s, with no button, then leaves', () => {
    render(<ToastLayer />)
    act(() => {
      showStatus('Putting everything back…', undefined, [{ label: 'Cancel', keys: 'Escape', run: () => {}, gone: true }])
    })
    act(() => {
      clearStatus('Cancelled. Nothing changed.', 'cancelled')
    })
    expect(pill()?.textContent).toBe('Cancelled. Nothing changed.')
    expect(pill()?.querySelector('.toast-action')).toBeNull()
    expect(pill()?.classList.contains('toast--status')).toBe(false)
    act(() => {
      vi.advanceTimersByTime(TOAST_HOLD_MS - 1)
    })
    expect(pill()?.classList.contains('is-leaving')).toBe(false)
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(pill()?.classList.contains('is-leaving')).toBe(true)
  })
})

// The opening card (EA15d, docs/plans/ea15d-waiting-screens.md, §4.1;
// design-system D145): one line that grows, on the window's clock from the
// first `opening` status it heard. The 0.3 s before the card shows are its
// stylesheet's (`.workspace-opening`'s delay), and the e2e spec holds them.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render } from '@testing-library/react'
import type { OpeningProgress, WorkspaceStatus } from '@aleph/shared'
import { WorkspaceOpening } from './WorkspaceOpening.js'

const skipped = vi.hoisted(() => ({ calls: 0 }))
vi.mock('../lib/base-wait.js', () => ({
  skipBaseWait: () => {
    skipped.calls++
    return Promise.resolve()
  },
}))

const opening = (progress?: OpeningProgress): WorkspaceStatus => ({
  path: '/u/Notes/home.org',
  dir: '/u/Notes',
  status: 'opening',
  ...(progress === undefined ? {} : { progress }),
})

const line = (): string | null | undefined => document.querySelector('.workspace-opening-line')?.textContent
const bar = (): Element | null => document.querySelector('.workspace-opening .progress-bar')
const long = (): Element | null => document.querySelector('.workspace-opening-long')

function wait(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('the opening card', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('names the workspace and the phase, with no count before 1 s, a count from 1 s and a bar from 5 s', () => {
    const settle = (done: number): OpeningProgress => ({ phase: 'settle', done, total: 45_901, unit: 'nodes' })
    const { rerender } = render(<WorkspaceOpening status={opening(settle(1_000))} />)
    expect(document.querySelector('.workspace-opening .workspace-setup-title')?.textContent).toBe('Opening Notes…')
    expect(line()).toBe('Finishing your last changes…')
    expect(bar()).toBeNull()
    wait(1_000)
    expect(line()).toBe('Finishing your last changes: 1,000 of 45,901 nodes…')
    expect(bar()).toBeNull()
    rerender(<WorkspaceOpening status={opening(settle(12_000))} />)
    expect(line()).toBe('Finishing your last changes: 12,000 of 45,901 nodes…')
    wait(4_000)
    expect(bar()?.getAttribute('aria-valuenow')).toBe('12000')
    expect(bar()?.getAttribute('aria-valuemax')).toBe('45901')
    // The bar steps with each report, at once.
    rerender(<WorkspaceOpening status={opening(settle(30_000))} />)
    expect(bar()?.getAttribute('aria-valuenow')).toBe('30000')
    expect(line()).toBe('Finishing your last changes: 30,000 of 45,901 nodes…')
  })

  it('shows no bar for a phase with no count, however long it runs', () => {
    render(<WorkspaceOpening status={opening({ phase: 'load' })} />)
    wait(10_000)
    expect(line()).toBe('Reading your notes…')
    expect(bar()).toBeNull()
  })

  it('ends the line with the seconds so far once it has stood still 15 s, and says quitting is safe at 60 s', () => {
    render(<WorkspaceOpening status={opening({ phase: 'join' })} />)
    wait(14_000)
    expect(line()).toBe('Reading your other devices’ changes…')
    wait(1_000)
    expect(line()).toBe('Reading your other devices’ changes… 15 s')
    wait(5_000)
    expect(line()).toBe('Reading your other devices’ changes… 20 s')
    expect(long()).toBeNull()
    wait(40_000)
    expect(line()).toBe('Reading your other devices’ changes… 1 min')
    expect(long()?.textContent).toBe('This is taking longer than usual. Quitting is safe: Aleph picks up where it stopped at the next open.')
    wait(20_000)
    expect(line()).toBe('Reading your other devices’ changes… 1 min 20 s')
  })

  it('counts the 15 s and the 60 s again from a change of phase or count, and the seconds go with the change', () => {
    const { rerender } = render(<WorkspaceOpening status={opening({ phase: 'load' })} />)
    wait(16_000)
    expect(line()).toBe('Reading your notes… 16 s')
    rerender(<WorkspaceOpening status={opening({ phase: 'join' })} />)
    expect(line()).toBe('Reading your other devices’ changes…')
    wait(14_000)
    expect(line()).toBe('Reading your other devices’ changes…')
    wait(1_000)
    // The seconds are the whole wait's, from the card's first status.
    expect(line()).toBe('Reading your other devices’ changes… 31 s')
    wait(44_000)
    expect(long()).toBeNull()
    wait(1_000)
    expect(long()).not.toBeNull()
    // A report that changes nothing changes no clock.
    rerender(<WorkspaceOpening status={opening({ phase: 'join' })} />)
    wait(1_000)
    expect(line()).toBe('Reading your other devices’ changes… 1 min 17 s')
    expect(long()).not.toBeNull()
  })

  it('gets the workspace ready before any phase is heard, and names a workspace with no folder yet', () => {
    render(<WorkspaceOpening status={{ path: null, dir: null, status: 'opening' }} />)
    expect(document.querySelector('.workspace-setup-title')?.textContent).toBe('Opening your workspace…')
    expect(line()).toBe('Getting the workspace ready…')
  })

  describe('while it waits for the workspace’s base (#1378)', () => {
    const skip = (): Element | null => document.querySelector('.workspace-opening-skip')
    const button = (): HTMLButtonElement | null => document.querySelector('.workspace-opening-skip button')

    it('holds the skip block closed before 5 s and opens it from 5 s, with its sentence and its button', () => {
      render(<WorkspaceOpening status={opening({ phase: 'base', done: 63, total: 64, unit: 'files' })} />)
      expect(skip()).not.toBeNull()
      expect(skip()?.classList.contains('is-shown')).toBe(false)
      expect(button()?.tabIndex).toBe(-1)
      wait(4_900)
      expect(skip()?.classList.contains('is-shown')).toBe(false)
      wait(100)
      expect(skip()?.classList.contains('is-shown')).toBe(true)
      expect(document.querySelector('.workspace-opening-skip-help')?.textContent).toBe(
        'Aleph adds your other devices’ changes when they arrive, and keeps what you write here.',
      )
      expect(button()?.textContent).toBe('Open now')
      expect(button()?.tabIndex).toBe(0)
      expect(line()).toBe('Waiting for your other devices’ changes to sync: 63 of 64 files…')
    })

    it('has no skip block in any other phase', () => {
      const { rerender } = render(<WorkspaceOpening status={opening({ phase: 'load' })} />)
      wait(6_000)
      expect(skip()).toBeNull()
      rerender(<WorkspaceOpening status={opening({ phase: 'base' })} />)
      expect(skip()?.classList.contains('is-shown')).toBe(true)
      rerender(<WorkspaceOpening status={opening({ phase: 'join' })} />)
      expect(skip()).toBeNull()
    })

    it('asks once on the press and disables the button at once', () => {
      skipped.calls = 0
      render(<WorkspaceOpening status={opening({ phase: 'base' })} />)
      wait(5_000)
      const b = button()
      if (b === null) throw new Error('no button')
      fireEvent.click(b)
      expect(skipped.calls).toBe(1)
      expect(b.disabled).toBe(true)
      fireEvent.click(b)
      expect(skipped.calls).toBe(1)
    })

    it('says no “taking longer” sentence while it waits, however long', () => {
      render(<WorkspaceOpening status={opening({ phase: 'base' })} />)
      wait(60_000)
      expect(long()).toBeNull()
      expect(line()).toBe('Waiting for your other devices’ changes to sync… 1 min')
    })
  })
})

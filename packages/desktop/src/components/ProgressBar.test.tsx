// The one progress bar (EA15d, design-system D145): its fill is how far the
// wait has got, it tells a screen reader the same, and it never runs past
// its ends.

import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ProgressBar } from './ProgressBar.js'

const fill = (bar: HTMLElement): string => (bar.firstElementChild as HTMLElement).style.width

describe('ProgressBar', () => {
  it('fills as far as the wait has got, and says so to a screen reader', () => {
    render(<ProgressBar done={1200} total={4000} label="Getting ready: 1,200 of 4,000 nodes…" />)
    const bar = screen.getByRole('progressbar', { name: 'Getting ready: 1,200 of 4,000 nodes…' })
    expect(fill(bar)).toBe('30%')
    expect(bar.getAttribute('aria-valuenow')).toBe('1200')
    expect(bar.getAttribute('aria-valuemin')).toBe('0')
    expect(bar.getAttribute('aria-valuemax')).toBe('4000')
    expect(bar.className).toBe('progress-bar')
  })

  it('stays between empty and full, and is empty with nothing to count', () => {
    const { rerender } = render(<ProgressBar done={9} total={5} label="over" />)
    expect(fill(screen.getByRole('progressbar'))).toBe('100%')
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('5')
    rerender(<ProgressBar done={-3} total={5} label="under" />)
    expect(fill(screen.getByRole('progressbar'))).toBe('0%')
    rerender(<ProgressBar done={0} total={0} label="none" />)
    expect(fill(screen.getByRole('progressbar'))).toBe('0%')
  })

  it('draws 2px along a pill’s edge, a caller’s class beside its own', () => {
    render(<ProgressBar done={1} total={2} label="half" thin className="toast-progress" />)
    expect(screen.getByRole('progressbar').className).toBe('progress-bar progress-bar--thin toast-progress')
  })
})

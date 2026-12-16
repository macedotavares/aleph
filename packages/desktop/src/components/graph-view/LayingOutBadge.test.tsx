// The Graph's "Laying out N%" badge (EA14d, part 4): a whole layout reports
// its percent through the badge's own setter, so each step draws the badge
// and leaves the view around it as it was (backlog #1629: about 190 steps a
// first layout at 28,000 blocks, each one drawing the whole view before).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { useRef, type MutableRefObject } from 'react'
import { LayingOutBadge, type SetLayingOut } from './LayingOutBadge.js'

afterEach(() => {
  vi.useRealTimers()
})

/** A stand-in for the view: counts its own renders and hands out the badge's setter. */
function View({ renders, out }: { renders: { n: number }; out: MutableRefObject<SetLayingOut | null> }) {
  renders.n += 1
  const setter = useRef<SetLayingOut | null>(null)
  out.current = (value) => {
    setter.current?.(value)
  }
  return (
    <div className="graph-stats">
      12 nodes
      <LayingOutBadge setterRef={setter} />
    </div>
  )
}

describe('LayingOutBadge', () => {
  it('shows each step of the layout and draws the view around it once', () => {
    const renders = { n: 0 }
    const set: MutableRefObject<SetLayingOut | null> = { current: null }
    const { container } = render(<View renders={renders} out={set} />)
    expect(container.querySelector('.graph-stats-laying-out')).toBeNull()
    for (const percent of [5, 40, 77]) {
      act(() => {
        set.current?.(percent)
      })
      expect(container.querySelector('.graph-stats-laying-out')?.textContent).toBe(` · Laying out ${String(percent)}%`)
    }
    expect(renders.n).toBe(1)
  })

  it('fades its last percent out once the layout ends, then leaves', () => {
    vi.useFakeTimers()
    const set: MutableRefObject<SetLayingOut | null> = { current: null }
    const { container } = render(<View renders={{ n: 0 }} out={set} />)
    act(() => {
      set.current?.(90)
    })
    act(() => {
      set.current?.(null)
    })
    const badge = container.querySelector('.graph-stats-laying-out')
    expect(badge?.className).toBe('graph-stats-laying-out is-leaving')
    expect(badge?.textContent).toBe(' · Laying out 90%')
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(container.querySelector('.graph-stats-laying-out')).toBeNull()
  })
})

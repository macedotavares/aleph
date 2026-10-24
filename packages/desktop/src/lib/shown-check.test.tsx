// The window's check of what it shows (EA6, `lib/shown-check.ts`): once a
// landing settles, what a hook shows is read again; a difference that holds
// through a second quiet moment is reported, one that heals is not.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

const report = vi.fn<(text: string) => Promise<void>>(async () => {})

beforeEach(() => {
  vi.resetModules()
  report.mockClear()
  ;(window as unknown as { aleph: unknown }).aleph = { verifyChanges: true, reportChangeMiss: report }
})

afterEach(() => {
  delete (window as unknown as { aleph?: unknown }).aleph
})

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe("the window's check", () => {
  it('reports what a hook shows unlike a fresh read, once it holds', async () => {
    const { shownCheck, useShownCheck } = await import('./shown-check.js')
    function Shows({ value, fresh }: { value: number; fresh: number }) {
      useShownCheck('the count', () => Promise.resolve(fresh), value)
      return null
    }
    render(<Shows value={1} fresh={2} />)
    shownCheck.landed([7])
    await wait(800)
    expect(report).toHaveBeenCalledOnce()
    expect(report.mock.calls[0]![0]).toContain('the count, after change sets 7')
  })

  it('reports nothing for what matches, or for a read that catches up', async () => {
    const { shownCheck, useShownCheck } = await import('./shown-check.js')
    let fresh = 2
    function Shows({ value }: { value: number }) {
      useShownCheck('the count', () => Promise.resolve(fresh), value)
      return null
    }
    const view = render(<Shows value={2} />)
    shownCheck.landed([1])
    await wait(450)
    expect(report).not.toHaveBeenCalled()

    // Shown behind, then caught up before the second read.
    fresh = 3
    shownCheck.landed([2])
    await wait(450)
    view.rerender(<Shows value={3} />)
    await wait(400)
    expect(report).not.toHaveBeenCalled()
  })

  it('is off without the switch', async () => {
    ;(window as unknown as { aleph: unknown }).aleph = { reportChangeMiss: report }
    const { shownCheck, useShownCheck } = await import('./shown-check.js')
    function Shows() {
      useShownCheck('the count', () => Promise.resolve(2), 1)
      return null
    }
    render(<Shows />)
    shownCheck.landed([1])
    await wait(800)
    expect(report).not.toHaveBeenCalled()
  })
})

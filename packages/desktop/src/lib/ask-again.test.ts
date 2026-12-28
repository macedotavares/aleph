import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { askAgain, FIRST_WAIT_MS, LONGEST_WAIT_MS } from './ask-again.js'

const seen = vi.spyOn(document, 'visibilityState', 'get')
let stop = (): void => undefined

beforeEach(() => {
  vi.useFakeTimers()
  seen.mockReturnValue('visible')
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

describe('asking again', () => {
  it('waits longer and longer while nothing changes, and a short while after a change', async () => {
    const ask = vi.fn(() => Promise.resolve(false))
    stop = askAgain(ask)
    expect(ask).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(FIRST_WAIT_MS)
    expect(ask).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10 * LONGEST_WAIT_MS)
    const quiet = ask.mock.calls.length
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS)
    expect(ask).toHaveBeenCalledTimes(quiet + 1)
    ask.mockResolvedValueOnce(true)
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS)
    await vi.advanceTimersByTimeAsync(FIRST_WAIT_MS)
    expect(ask).toHaveBeenCalledTimes(quiet + 3)
  })

  it('asks nothing while the window can’t be seen, and at once when it can', async () => {
    const ask = vi.fn(() => Promise.resolve(false))
    seen.mockReturnValue('hidden')
    stop = askAgain(ask)
    await vi.advanceTimersByTimeAsync(5 * LONGEST_WAIT_MS)
    expect(ask).not.toHaveBeenCalled()
    seen.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('stops', async () => {
    const ask = vi.fn(() => Promise.resolve(true))
    askAgain(ask)()
    await vi.advanceTimersByTimeAsync(5 * LONGEST_WAIT_MS)
    expect(ask).toHaveBeenCalledTimes(1)
  })
})

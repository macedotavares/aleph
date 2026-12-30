// The windows hand over what is typed before they go (backlog #2248): every
// window is asked and waited for, one that hangs for the limit alone, and one
// that crashes, closes or starts over no longer than that.

import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHandOver, HAND_OVER_MS, handOverBeforeClose, type AskedPage } from './hand-over.js'

/** A window's page that keeps the questions it is asked. */
class Page extends EventEmitter implements AskedPage {
  asked: number[] = []
  destroyed = false
  crashed = false
  loading = false
  isDestroyed = () => this.destroyed
  isCrashed = () => this.crashed
  isLoadingMainFrame = () => this.loading
  send(_channel: string, id: number): void {
    this.asked.push(id)
  }
}

/** Whether `promise` has ended, once what is due now has run. */
async function ended(promise: Promise<void>): Promise<boolean> {
  let done = false
  void promise.then(() => {
    done = true
  })
  await vi.advanceTimersByTimeAsync(0)
  return done
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('asking the windows', () => {
  it('waits for both of two windows, whichever answers first', async () => {
    const handOver = createHandOver()
    const [a, b] = [new Page(), new Page()]
    const all = handOver.ask([a, b])
    handOver.answered(b.asked[0] ?? -1)
    expect(await ended(all)).toBe(false)
    handOver.answered(a.asked[0] ?? -1)
    expect(await ended(all)).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('waits for a window that never answers for the limit, and no longer', async () => {
    const handOver = createHandOver()
    const [answers, hangs] = [new Page(), new Page()]
    const all = handOver.ask([answers, hangs])
    handOver.answered(answers.asked[0] ?? -1)
    await vi.advanceTimersByTimeAsync(HAND_OVER_MS - 1)
    expect(await ended(all)).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await ended(all)).toBe(true)
    expect(console.error).toHaveBeenCalledOnce()
    // Its answer, come late, is nobody's.
    handOver.answered(hangs.asked[0] ?? -1)
  })

  it.each(['render-process-gone', 'destroyed', 'did-navigate'] as const)('waits no longer for a window whose page ends with %s', async (end) => {
    const page = new Page()
    const all = createHandOver().ask([page])
    expect(await ended(all)).toBe(false)
    page.emit(end)
    expect(await ended(all)).toBe(true)
    expect(page.eventNames()).toEqual([])
  })

  it.each(['destroyed', 'crashed', 'loading'] as const)('asks nothing of a window that is %s', async (state) => {
    const page = new Page()
    page[state] = true
    expect(await ended(createHandOver().ask([page]))).toBe(true)
    expect(page.asked).toEqual([])
  })

  it('ends at once with no window', async () => {
    expect(await ended(createHandOver().ask([]))).toBe(true)
  })
})

describe('a window that closes', () => {
  /** A window whose `close` runs its listeners and goes unless one prevents it. */
  function windowOn(page: Page, over = false) {
    const handOver = createHandOver()
    const events = new EventEmitter()
    const win = {
      webContents: page,
      gone: false,
      on: (event: 'close', listener: (e: { preventDefault(): void }) => void) => events.on(event, listener),
      isDestroyed: () => win.gone,
      close: () => {
        const preventDefault = vi.fn()
        events.emit('close', { preventDefault })
        win.gone = preventDefault.mock.calls.length === 0
      },
    }
    handOverBeforeClose(win, handOver, () => over)
    return { win, handOver }
  }

  it('stays until its page has handed over, asked once however often it is closed', async () => {
    const page = new Page()
    const { win, handOver } = windowOn(page)
    win.close()
    win.close()
    expect(win.gone).toBe(false)
    expect(page.asked).toHaveLength(1)
    handOver.answered(page.asked[0] ?? -1)
    await vi.advanceTimersByTimeAsync(0)
    expect(win.gone).toBe(true)
  })

  it('closes after the limit when its page hangs', async () => {
    const { win } = windowOn(new Page())
    win.close()
    await vi.advanceTimersByTimeAsync(HAND_OVER_MS)
    expect(win.gone).toBe(true)
  })

  it('closes at once at a quit that has asked it already', () => {
    const page = new Page()
    const { win } = windowOn(page, true)
    win.close()
    expect(win.gone).toBe(true)
    expect(page.asked).toEqual([])
  })
})

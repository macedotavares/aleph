import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LAYOUT_WAIT_MS, layoutShown } from './layout-shown.js'

// A layout's switch waits inside the view's cross-fade, and a view transition
// draws no frame until its update settles: an animation frame asked for there
// runs only once Chromium gives the transition up, 4 s later (measured on the
// Linux build, 2026-12-16). The wait looked on animation frames, so every
// switch held the window for those 4 s (backlog #1646). Here the frames are
// held the same way: the wait must settle by its timers alone.

const LIST = 'list-0000-4000-a000-000000000001'

function list(dress: string | null): HTMLElement {
  const main = document.createElement('main')
  main.className = 'app-main'
  const item = document.createElement('div')
  item.className = 'outline-item'
  const row = document.createElement('div')
  row.className = 'outline-item-row'
  row.dataset['parentBlockId'] = LIST
  item.append(row)
  main.append(item)
  document.body.replaceChildren(main)
  if (dress !== null) item.classList.add(dress)
  return item
}

describe('layoutShown, with no frame drawn, as inside a view transition', () => {
  let settled: boolean
  const watch = (p: Promise<void>) => {
    settled = false
    void p.then(() => {
      settled = true
    })
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] })
    // Held: a frame asked for never comes while the update runs.
    vi.stubGlobal('requestAnimationFrame', () => 0)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it('settles at its cap when the rows never take the dress', async () => {
    list(null)
    watch(layoutShown(LIST, 'cards'))
    await vi.advanceTimersByTimeAsync(LAYOUT_WAIT_MS - 50)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(settled).toBe(true)
  })

  it('settles within a frame’s time of the rows taking their new dress', async () => {
    const item = list(null)
    watch(layoutShown(LIST, 'cards'))
    await vi.advanceTimersByTimeAsync(60)
    expect(settled).toBe(false)
    item.classList.add('card-row')
    await vi.advanceTimersByTimeAsync(20)
    expect(settled).toBe(true)
  })

  it('settles at once when the rows wear the dress already, or the list shows none', async () => {
    list('doc-row')
    watch(layoutShown(LIST, 'document'))
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(true)
    document.body.replaceChildren()
    watch(layoutShown(LIST, 'tabs'))
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(true)
  })

  it('waits for the outline’s rows to shed a dress the old layout gave them', async () => {
    const item = list('card-row')
    watch(layoutShown(LIST, 'outline'))
    await vi.advanceTimersByTimeAsync(40)
    expect(settled).toBe(false)
    item.classList.remove('card-row')
    await vi.advanceTimersByTimeAsync(20)
    expect(settled).toBe(true)
  })
})

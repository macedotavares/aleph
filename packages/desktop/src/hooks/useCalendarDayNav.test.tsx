// A Calendar page's buttons count from the day the last press asked for, and
// an answer a later press or jump overtook never lands (backlog #1502,
// docs/plans/day-page-steps.md). A past version's Calendar page reads the days
// that version holds. A read that fails leaves every day greyed out, so it
// says why in the console (CH3 step 1, aleph/catch-explains): before, the
// failure went unseen.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { present, type CalendarDay, type CalendarPath } from '@aleph/shared'
import { useCalendarDayNav } from './useCalendarDayNav.js'

const { listCalendarDays, getOrCreateDate, getOrCreateToday, prefetchPage, inPast } = vi.hoisted(() => ({
  listCalendarDays: vi.fn<() => Promise<CalendarDay[]>>(),
  getOrCreateDate: vi.fn<(year: number, month: number, day: number) => Promise<CalendarPath>>(),
  getOrCreateToday: vi.fn<() => Promise<CalendarPath>>(),
  prefetchPage: vi.fn<(blockId: string) => Promise<null>>(),
  inPast: { value: true },
}))

vi.mock('../services/local-data-service.js', () => ({ localDataService: { listCalendarDays, getOrCreateDate, getOrCreateToday } }))
vi.mock('../contexts/HistoryContext.js', () => ({ useHistoryInView: () => inPast.value }))
vi.mock('./usePrefetchPage.js', () => ({ usePrefetchPage: () => prefetchPage }))

afterEach(() => {
  vi.restoreAllMocks()
  listCalendarDays.mockReset()
  getOrCreateDate.mockReset()
  getOrCreateToday.mockReset()
  prefetchPage.mockReset()
  inPast.value = true
})

interface Pending {
  year: number
  month: number
  day: number
  resolve: (path: CalendarPath) => void
  reject: (error: Error) => void
}

/** `getOrCreateDate` and `getOrCreateToday` answer when the test says so. */
function deferredReads() {
  const pending: Pending[] = []
  const today: Array<{ resolve: (path: CalendarPath) => void }> = []
  getOrCreateDate.mockImplementation(
    (year, month, day) =>
      new Promise<CalendarPath>((resolve, reject) => {
        pending.push({ year, month, day, resolve, reject })
      }),
  )
  getOrCreateToday.mockImplementation(
    () =>
      new Promise<CalendarPath>((resolve) => {
        today.push({ resolve })
      }),
  )
  prefetchPage.mockResolvedValue(null)
  return { pending, today }
}

const pathOf = (name: string): CalendarPath => ({ dayId: `day-${name}`, monthId: 'month', yearId: 'year' })
const asked = (pending: Pending[]) => pending.map((p) => `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`)
const flush = () => act(async () => {})

describe('the buttons count from the day the last press asked for', () => {
  function mount(shown = new Date(2026, 2, 14)) {
    inPast.value = false
    const reads = deferredReads()
    const navigated = vi.fn<(path: CalendarPath, opts?: { step?: boolean }) => void>()
    const hook = renderHook(({ date }) => useCalendarDayNav(date, navigated), { initialProps: { date: shown } })
    return { ...reads, navigated, hook }
  }

  it('asks for the three days before when Previous day is pressed three times before any answer', () => {
    const { pending, hook } = mount()
    act(() => {
      void hook.result.current.step(-1)
    })
    act(() => {
      void hook.result.current.step(-1)
    })
    act(() => {
      void hook.result.current.step(-1)
    })
    expect(asked(pending)).toEqual(['2026-03-13', '2026-03-12', '2026-03-11'])
  })

  it('lands only the last day when the answers come in order, once, as a step', async () => {
    const { pending, navigated, hook } = mount()
    for (let i = 0; i < 3; i++)
      act(() => {
        void hook.result.current.step(-1)
      })
    for (const [i, p] of pending.entries()) {
      await act(async () => {
        p.resolve(pathOf(String(i)))
      })
    }
    expect(navigated).toHaveBeenCalledTimes(1)
    expect(navigated).toHaveBeenCalledWith(pathOf('2'), { step: true })
  })

  it('lands only the last day when it is answered first', async () => {
    const { pending, navigated, hook } = mount()
    for (let i = 0; i < 3; i++)
      act(() => {
        void hook.result.current.step(-1)
      })
    await act(async () => {
      present(pending[2]).resolve(pathOf('2'))
    })
    await act(async () => {
      present(pending[0]).resolve(pathOf('0'))
    })
    await act(async () => {
      present(pending[1]).resolve(pathOf('1'))
    })
    expect(navigated).toHaveBeenCalledTimes(1)
    expect(navigated).toHaveBeenCalledWith(pathOf('2'), { step: true })
  })

  it('counts from the shown day once it has caught up', async () => {
    const { pending, hook } = mount()
    act(() => {
      void hook.result.current.step(-1)
    })
    await act(async () => {
      present(pending[0]).resolve(pathOf('0'))
    })
    hook.rerender({ date: new Date(2026, 2, 13) })
    act(() => {
      void hook.result.current.step(-1)
    })
    expect(asked(pending)).toEqual(['2026-03-13', '2026-03-12'])
  })

  it('counts from the day a Back came to, with nothing in flight', async () => {
    const { pending, hook } = mount()
    act(() => {
      void hook.result.current.step(-1)
    })
    await act(async () => {
      present(pending[0]).resolve(pathOf('0'))
    })
    hook.rerender({ date: new Date(2026, 4, 1) })
    act(() => {
      void hook.result.current.step(1)
    })
    expect(asked(pending)).toEqual(['2026-03-13', '2026-05-02'])
  })

  it('lands only Today when it comes after a step, whichever answers last', async () => {
    const { pending, today, navigated, hook } = mount()
    act(() => {
      void hook.result.current.step(-1)
    })
    act(() => {
      void hook.result.current.navigateToToday()
    })
    await act(async () => {
      present(today[0]).resolve(pathOf('today'))
    })
    await act(async () => {
      present(pending[0]).resolve(pathOf('step'))
    })
    expect(navigated).toHaveBeenCalledTimes(1)
    expect(navigated).toHaveBeenCalledWith(pathOf('today'), undefined)
  })

  it('reads the page of a step ahead before it lands, and a jump with none', async () => {
    const { pending, today, navigated, hook } = mount()
    act(() => {
      void hook.result.current.step(-1)
    })
    await act(async () => {
      present(pending[0]).resolve(pathOf('0'))
    })
    expect(prefetchPage).toHaveBeenCalledWith('day-0')
    prefetchPage.mockClear()
    act(() => {
      void hook.result.current.navigateToToday()
    })
    await act(async () => {
      present(today[0]).resolve(pathOf('today'))
    })
    expect(prefetchPage).not.toHaveBeenCalled()
    expect(navigated).toHaveBeenCalledTimes(2)
  })

  it('logs a failed answer, and the next step counts from the shown day', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { pending, hook } = mount()
    const failure = new Error('the main process is gone')
    act(() => {
      void hook.result.current.step(-1)
    })
    await act(async () => {
      present(pending[0]).reject(failure)
    })
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('[calendar]'), failure)
    act(() => {
      void hook.result.current.step(-1)
    })
    await flush()
    expect(asked(pending)).toEqual(['2026-03-13', '2026-03-13'])
  })
})

describe("a past version's days", () => {
  it('a read that fails is logged, and no day is offered', async () => {
    inPast.value = true
    const failure = new Error('the version is gone')
    listCalendarDays.mockRejectedValue(failure)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useCalendarDayNav(new Date(2026, 2, 14), () => {}))
    await waitFor(() => {
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('[calendar]'), failure)
    })
    expect(result.current.pastDays).toBeNull()
  })

  it('two steps back count from the day the first asked for, and only the last lands', async () => {
    inPast.value = true
    const day = (iso: string): CalendarDay => ({ iso, blockId: `block-${iso}`, placementId: `placement-${iso}`, monthId: 'month', yearId: 'year' })
    listCalendarDays.mockResolvedValue([day('2026-03-14'), day('2026-03-10'), day('2026-03-01')])
    prefetchPage.mockResolvedValue(null)
    const navigated = vi.fn<(path: CalendarPath, opts?: { step?: boolean }) => void>()
    const { result } = renderHook(() => useCalendarDayNav(new Date(2026, 2, 14), navigated))
    await waitFor(() => {
      expect(result.current.pastDays).not.toBeNull()
    })
    act(() => {
      void result.current.step(-1)
    })
    act(() => {
      void result.current.step(-1)
    })
    await flush()
    expect(navigated).toHaveBeenCalledTimes(1)
    expect(navigated).toHaveBeenCalledWith({ dayId: 'block-2026-03-01', monthId: 'month', yearId: 'year' }, { step: true })
  })
})

describe('a press while a fade runs', () => {
  function withButton() {
    inPast.value = false
    const layout = document.createElement('div')
    const main = document.createElement('div')
    main.className = 'app-main'
    const button = document.createElement('button')
    button.className = 'calendar-nav-btn'
    button.getBoundingClientRect = () => ({ left: 100, right: 200, top: 50, bottom: 80, width: 100, height: 30, x: 100, y: 50, toJSON: () => ({}) })
    const pressed = vi.fn()
    button.addEventListener('click', pressed)
    const overlay = document.createElement('div')
    main.append(button)
    layout.append(main, overlay)
    document.body.append(layout)
    renderHook(() => useCalendarDayNav(new Date(2026, 2, 14), () => {}))
    return { button, pressed, layout, overlay }
  }

  afterEach(() => {
    document.documentElement.classList.remove('view-fading')
    document.body.replaceChildren()
  })

  const pressAt = (target: Element, x: number, y: number) => {
    target.dispatchEvent(new MouseEvent('pointerdown', { clientX: x, clientY: y, bubbles: true }))
  }
  const clickAt = (target: Element, x: number, y: number) => {
    target.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true }))
  }

  it('is handed to the day button under it when the layout took it, since the fading column takes no pointer', () => {
    const { pressed, layout } = withButton()
    document.documentElement.classList.add('view-fading')
    pressAt(layout, 150, 65)
    expect(pressed).toHaveBeenCalledTimes(1)
  })

  it('is handed over at the press, with no click after it, as with a side pane open', () => {
    const { pressed, layout } = withButton()
    document.documentElement.classList.add('view-fading')
    pressAt(layout, 150, 65)
    pressAt(layout, 150, 65)
    expect(pressed).toHaveBeenCalledTimes(2)
  })

  it('is left alone with no fade running, off the button, on an overlay, or when it hit the button itself', () => {
    const { pressed, button, layout, overlay } = withButton()
    pressAt(layout, 150, 65)
    document.documentElement.classList.add('view-fading')
    pressAt(layout, 500, 500)
    pressAt(overlay, 150, 65)
    clickAt(layout, 150, 65)
    expect(pressed).not.toHaveBeenCalled()
    pressAt(button, 150, 65)
    expect(pressed).not.toHaveBeenCalled()
    clickAt(button, 150, 65)
    expect(pressed).toHaveBeenCalledTimes(1)
  })
})

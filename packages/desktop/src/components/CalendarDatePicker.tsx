import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDismiss } from '../hooks/useDismiss.js'
import { useOverlayLeave } from '../hooks/useOverlayLeave.js'
import { MONTH_NAMES } from '../lib/calendar.js'
import { popFrom } from '../lib/overlay-motion.js'
import { localDataService } from '../services/local-data-service.js'
import { Icon } from './Icon.js'

interface CalendarDatePickerProps {
  // Anchor rectangle in viewport coords; the popover positions itself just
  // below the anchor's left edge (and reflows up if it would clip).
  anchorRect: DOMRect
  // Date to land on / highlight as "viewing now". Defaults to today.
  selected?: Date | null
  onPick: (year: number, month: number, day: number) => void
  onClose: () => void
  // Element that opens this picker. A press on it closes the picker, and its
  // click doesn't open it again (`useDismiss`).
  triggerRef?: React.RefObject<HTMLElement | null>
  // A range's end: the days from `selected` to it are marked, and it is
  // selected too (docs/plans/datetime.md, DT1).
  rangeEnd?: Date | null
  // What Escape does, when it differs from a press outside.
  onEscape?: () => void
  // What Enter does when no control of the picker's own takes it: a Date
  // value's picker writes its draft, whatever has focus.
  onEnter?: () => void
  // Above the month: a Date value's typed field (DT2).
  header?: ReactNode
  // Under the grid: a Date value's start, end and times.
  footer?: ReactNode
}

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

function startOfMonth(year: number, month: number): Date {
  return new Date(year, month, 1)
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function CalendarDatePicker({
  anchorRect,
  selected,
  onPick,
  onClose,
  triggerRef,
  rangeEnd = null,
  onEscape,
  onEnter,
  header,
  footer,
}: CalendarDatePickerProps) {
  const today = new Date()
  const initial = selected ?? today
  const [viewYear, setViewYear] = useState(initial.getFullYear())
  const [viewMonth, setViewMonth] = useState(initial.getMonth())

  const ref = useRef<HTMLDivElement>(null)
  useOverlayLeave(ref)
  const [pos, setPos] = useState<{ left: number; top: number; origin: string; popDy: string }>({
    left: anchorRect.left,
    top: anchorRect.bottom + 4,
    origin: '0px 0px',
    popDy: '-2px',
  })

  // Clamp into the viewport once we know our size. Same pattern as ContextMenu.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const margin = 8
    let left = anchorRect.left
    let top = anchorRect.bottom + 4
    let flipped = false
    if (left + rect.width + margin > vw) {
      left = Math.max(margin, vw - rect.width - margin)
    }
    if (top + rect.height + margin > vh) {
      // Flip above the anchor when there's no room below.
      top = Math.max(margin, anchorRect.top - rect.height - 4)
      flipped = true
    }
    // It grows from the trigger's edge it opened at.
    const anchor = { x: anchorRect.left, y: flipped ? anchorRect.top : anchorRect.bottom }
    const { transformOrigin, popDy } = popFrom(anchor, { left, top, height: rect.height })
    setPos({ left, top, origin: transformOrigin, popDy })
  }, [anchorRect])

  useDismiss(ref, onClose, { trigger: triggerRef, closeOnScroll: true, ...(onEscape ? { onEscape } : {}) })

  // Enter with the focus outside the picker (on nothing, after a press on
  // its blank surface) is heard as Escape is, before the page's own key
  // handlers. Inside it, the fields and buttons take their own Enter.
  useEffect(() => {
    if (!onEnter) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Enter' || e.isComposing) return
      if (e.target instanceof Node && ref.current?.contains(e.target)) return
      e.preventDefault()
      e.stopPropagation()
      onEnter?.()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [onEnter])

  const stepMonth = (delta: number) => {
    const next = startOfMonth(viewYear, viewMonth + delta)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
  }

  // Direct-child counts per day, fetched lazily for whichever month is on
  // screen. The map is keyed by day-of-month (1..31). Re-runs when the
  // user steps months. Days that don't yet exist as blocks (lazy creation)
  // simply don't appear in the map → no dot rendered.
  const [dayCounts, setDayCounts] = useState<Map<number, number>>(new Map())
  useEffect(() => {
    let cancelled = false
    localDataService
      .getDayChildCounts(viewYear, viewMonth + 1)
      .then((rows) => {
        if (cancelled) return
        const m = new Map<number, number>()
        for (const [day, count] of rows) m.set(day, count)
        setDayCounts(m)
      })
      .catch(() => {
        if (!cancelled) setDayCounts(new Map())
      })
    return () => {
      cancelled = true
    }
  }, [viewYear, viewMonth])

  // Map a child-count to a 0..1 dot opacity. We use a fixed reference
  // ceiling rather than the visible month's max — otherwise a sparse
  // month where the busiest day only has 2 children would render that
  // 2-child day at full saturation. A log curve over a 30-child cap
  // gives a smooth ramp where typical "a few children" days read as a
  // gentle grey, and very busy days approach (but don't quite reach)
  // black, leaving headroom for visual contrast against the highlighted
  // "today" / "selected" cells.
  const DENSITY_FLOOR = 0.18
  const DENSITY_CEILING = 0.85
  const DENSITY_CAP = 30
  const densityFor = (count: number) => {
    if (count <= 0) return 0
    const t = Math.min(1, Math.log1p(count) / Math.log1p(DENSITY_CAP))
    return DENSITY_FLOOR + (DENSITY_CEILING - DENSITY_FLOOR) * t
  }

  // Build a 6×7 grid: leading blanks + days of month + trailing blanks.
  const firstWeekday = startOfMonth(viewYear, viewMonth).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: Array<{ day: number } | null> = []
  for (let i = 0; i < firstWeekday; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d })
  while (cells.length % 7 !== 0) cells.push(null)

  return createPortal(
    <div
      ref={ref}
      className="overlay-surface calendar-date-picker"
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        transformOrigin: pos.origin,
        '--pop-dy': pos.popDy,
      } as CSSProperties}
      onContextMenu={(e) => e.preventDefault()}
    >
      {header}
      <div className="calendar-date-picker-header">
        <button
          type="button"
          className="calendar-date-picker-step"
          onClick={() => stepMonth(-1)}
          aria-label="Previous month"
        >
          <Icon name="chevron_left" size={16} />
        </button>
        <span className="calendar-date-picker-title">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          className="calendar-date-picker-step"
          onClick={() => stepMonth(1)}
          aria-label="Next month"
        >
          <Icon name="chevron_right" size={16} />
        </button>
      </div>
      <div className="calendar-date-picker-weekdays">
        {WEEKDAY_INITIALS.map((w, i) => (
          <span key={i} className="calendar-date-picker-weekday">{w}</span>
        ))}
      </div>
      <div className="calendar-date-picker-grid">
        {cells.map((cell, i) => {
          if (cell === null) {
            return <span key={i} className="calendar-date-picker-cell is-empty" />
          }
          const cellDate = new Date(viewYear, viewMonth, cell.day)
          const isToday = isSameDay(cellDate, today)
          const isSelected =
            (!!selected && isSameDay(cellDate, selected)) || (!!rangeEnd && isSameDay(cellDate, rangeEnd))
          const inRange = !!selected && !!rangeEnd && cellDate > selected && cellDate < rangeEnd
          const cls = [
            'calendar-date-picker-cell',
            isToday ? 'is-today' : '',
            isSelected ? 'is-selected' : '',
            inRange ? 'is-in-range' : '',
          ].filter(Boolean).join(' ')
          const count = dayCounts.get(cell.day) ?? 0
          const density = densityFor(count)
          return (
            <button
              key={i}
              type="button"
              className={cls}
              onClick={() => onPick(viewYear, viewMonth + 1, cell.day)}
            >
              <span className="calendar-date-picker-cell-num">{cell.day}</span>
              {density > 0 && (
                <span
                  className="calendar-date-picker-cell-dot"
                  style={{ opacity: density }}
                  aria-label={`${count} ${count === 1 ? 'item' : 'items'}`}
                />
              )}
            </button>
          )
        })}
      </div>
      {footer}
    </div>,
    document.body,
  )
}

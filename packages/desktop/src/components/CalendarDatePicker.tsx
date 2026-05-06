import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MONTH_NAMES } from '../lib/calendar.js'

interface CalendarDatePickerProps {
  // Anchor rectangle in viewport coords; the popover positions itself just
  // below the anchor's left edge (and reflows up if it would clip).
  anchorRect: DOMRect
  // Date to land on / highlight as "viewing now". Defaults to today.
  selected?: Date | null
  onPick: (year: number, month: number, day: number) => void
  onClose: () => void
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

export function CalendarDatePicker({ anchorRect, selected, onPick, onClose }: CalendarDatePickerProps) {
  const today = new Date()
  const initial = selected ?? today
  const [viewYear, setViewYear] = useState(initial.getFullYear())
  const [viewMonth, setViewMonth] = useState(initial.getMonth())

  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: anchorRect.left,
    top: anchorRect.bottom + 4,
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
    if (left + rect.width + margin > vw) {
      left = Math.max(margin, vw - rect.width - margin)
    }
    if (top + rect.height + margin > vh) {
      // Flip above the anchor when there's no room below.
      top = Math.max(margin, anchorRect.top - rect.height - 4)
    }
    setPos({ left, top })
  }, [anchorRect])

  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    function onScroll() {
      onClose()
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [onClose])

  const stepMonth = (delta: number) => {
    const next = startOfMonth(viewYear, viewMonth + delta)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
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
      className="calendar-date-picker"
      style={{ position: 'fixed', left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="calendar-date-picker-header">
        <button
          type="button"
          className="calendar-date-picker-step"
          onClick={() => stepMonth(-1)}
          aria-label="Previous month"
        >
          <span className="material-symbols-rounded">chevron_left</span>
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
          <span className="material-symbols-rounded">chevron_right</span>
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
          const isSelected = !!selected && isSameDay(cellDate, selected)
          const cls = [
            'calendar-date-picker-cell',
            isToday ? 'is-today' : '',
            isSelected ? 'is-selected' : '',
          ].filter(Boolean).join(' ')
          return (
            <button
              key={i}
              type="button"
              className={cls}
              onClick={() => onPick(viewYear, viewMonth + 1, cell.day)}
            >
              {cell.day}
            </button>
          )
        })}
      </div>
    </div>,
    document.body,
  )
}

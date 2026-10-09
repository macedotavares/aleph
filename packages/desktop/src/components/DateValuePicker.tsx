import { useCallback, useRef, useState } from 'react'
import {
  compareDateTimes,
  dateValueLabel,
  formatTimeOfDay,
  normalizeDateValue,
  parseTimeOfDay,
  type DateTime,
  type DateValue,
} from '@aleph/shared'
import { CalendarDatePicker } from './CalendarDatePicker.js'
import { Icon } from './Icon.js'
import { parseNaturalDate } from '../lib/natural-dates.js'

// A Date value's picker (docs/plans/datetime.md, DT1): the month grid, and
// under it the value's start and, for a range, its end, each a day and,
// with time, a time of day. A click on the grid sets whichever end is
// active. A day field with no end keeps the one gesture: a click on a day
// picks it and closes. Otherwise the picker holds a draft, and closing it
// writes the draft; Escape closes without writing.
//
// Above the month, a field takes a date in words, in English or Portuguese
// ("amanhã 15h", "next friday 2pm-3pm", DT2): what it reads shows under it
// and becomes the draft, and Enter writes it. A time read on a field
// without time is kept, as a time is when the setting goes off.

type End = 'start' | 'end'

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function shortDay(p: DateTime): string {
  return `${SHORT_DAYS[new Date(p.y, p.m - 1, p.d).getDay()]} ${p.d} ${SHORT_MONTHS[p.m - 1]}`
}

function asDate(p: DateTime): Date {
  return new Date(p.y, p.m - 1, p.d)
}

export function DateValuePicker({
  anchorRect,
  value,
  withTime,
  onWrite,
  onClose,
  triggerRef,
  initialText = '',
}: {
  anchorRect: DOMRect
  /** The value the cell holds, or null when it holds none. */
  value: DateValue | null
  /** The definition's "with time": the picker offers a time of day. */
  withTime: boolean
  /** Write the value; the picker has closed. */
  onWrite: (next: DateValue) => void
  onClose: () => void
  triggerRef?: React.RefObject<HTMLElement | null>
  /** What "Type a date" starts with: the key that made the value (an empty field typed into). */
  initialText?: string | undefined
}) {
  const [draft, setDraftState] = useState<DateValue | null>(value)
  const [active, setActive] = useState<End>('start')
  // The draft as the closing handlers read it, written with the state, so
  // a time typed and Enter pressed in one keystroke reach the write.
  const draftRef = useRef(draft)
  const setDraft = (next: DateValue | null) => {
    draftRef.current = next
    setDraftState(next)
  }
  // A value with a time shows its time fields with the flag off, and so
  // does a draft that gained one, typed or by "+ Time" (your second look,
  // 2026-10-09: a day-only field had no way to a time in the picker).
  const [timesShown, setTimesShown] = useState(false)
  const times = withTime || timesShown || draft?.start.time != null || draft?.end?.time != null

  const finish = useCallback(() => {
    const d = draftRef.current
    onClose()
    if (d !== null) onWrite(normalizeDateValue(d))
  }, [onClose, onWrite])

  const pick = (y: number, m: number, d: number) => {
    const cur = draftRef.current
    const at = (old: DateTime | null): DateTime => ({ y, m, d, time: old?.time ?? null })
    if (cur === null || active === 'start') {
      const start = at(cur?.start ?? null)
      const next: DateValue = { start, end: cur?.end ?? null }
      // The one gesture: a day, and nothing more to set.
      if (!times && next.end === null) {
        onClose()
        onWrite(next)
        return
      }
      setDraft(next)
      return
    }
    const end = at(cur.end)
    // An end before the start swaps with it, the end staying active.
    if (compareDateTimes(end, cur.start) < 0) setDraft({ start: end, end: cur.start })
    else setDraft({ start: cur.start, end })
  }

  const setTime = (which: End, t: DateTime['time']) => {
    const d = draftRef.current
    if (d === null) return
    if (which === 'start') setDraft({ ...d, start: { ...d.start, time: t } })
    else if (d.end !== null) setDraft({ ...d, end: { ...d.end, time: t } })
  }

  const addEnd = () => {
    const today = new Date()
    const start: DateTime = draft?.start ?? { y: today.getFullYear(), m: today.getMonth() + 1, d: today.getDate(), time: null }
    setDraft({ start, end: { ...start } })
    setActive('end')
  }

  const dropEnd = () => {
    const d = draftRef.current
    if (d !== null) setDraft({ start: d.start, end: null })
    setActive('start')
  }

  const [typed, setTyped] = useState(initialText)
  const guess = typed.trim() === '' ? null : parseNaturalDate(typed)
  const header = (
    <div className="date-value-picker-typed">
      <input
        className="input"
        autoFocus
        value={typed}
        placeholder="Type a date"
        aria-label="Type a date"
        onChange={(e) => {
          setTyped(e.target.value)
          const next = e.target.value.trim() === '' ? null : parseNaturalDate(e.target.value)
          if (next !== null) setDraft(next)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          finish()
        }}
      />
      {typed.trim() !== '' && (
        <div className={`date-value-picker-guess${guess === null ? ' is-none' : ''}`}>
          {guess === null ? 'No date in that' : dateValueLabel(guess)}
        </div>
      )}
    </div>
  )

  const footer = (
    <div className="date-value-picker-footer">
      <EndRow
        label="Start"
        point={draft?.start ?? null}
        active={active === 'start'}
        times={times}
        onActivate={() => setActive('start')}
        onTime={(t) => setTime('start', t)}
        onEnter={finish}
      />
      {draft?.end ? (
        <EndRow
          label="End"
          point={draft.end}
          active={active === 'end'}
          times={times}
          onActivate={() => setActive('end')}
          onTime={(t) => setTime('end', t)}
          onEnter={finish}
          onRemove={dropEnd}
        />
      ) : (
        <button type="button" className="date-value-picker-add-end" onClick={addEnd}>
          + End
        </button>
      )}
      {!times && (
        <button type="button" className="date-value-picker-add-end" onClick={() => setTimesShown(true)}>
          + Time
        </button>
      )}
    </div>
  )

  return (
    <CalendarDatePicker
      anchorRect={anchorRect}
      selected={draft ? asDate(draft.start) : null}
      rangeEnd={draft?.end ? asDate(draft.end) : null}
      onPick={pick}
      onClose={finish}
      onEscape={onClose}
      {...(triggerRef ? { triggerRef } : {})}
      header={header}
      footer={footer}
    />
  )
}

function EndRow({
  label,
  point,
  active,
  times,
  onActivate,
  onTime,
  onEnter,
  onRemove,
}: {
  label: string
  point: DateTime | null
  active: boolean
  times: boolean
  onActivate: () => void
  onTime: (t: DateTime['time']) => void
  onEnter: () => void
  onRemove?: () => void
}) {
  const shown = point?.time ? formatTimeOfDay(point.time) : ''
  const [text, setText] = useState(shown)
  const [lastShown, setLastShown] = useState(shown)
  // A time set from outside the field (a swap of the ends) shows at once.
  if (shown !== lastShown) {
    setLastShown(shown)
    setText(shown)
  }
  const apply = (): void => {
    if (text.trim() === '') return onTime(null)
    const t = parseTimeOfDay(text)
    if (t === null) setText(shown)
    else {
      onTime(t)
      setText(formatTimeOfDay(t))
    }
  }
  return (
    <div className={`date-value-picker-row${active ? ' is-active' : ''}`}>
      <button type="button" className="date-value-picker-end" onClick={onActivate}>
        <span className="date-value-picker-label">{label}</span>
        <span className="date-value-picker-day">{point ? shortDay(point) : 'Pick a day'}</span>
      </button>
      {times && point && (
        <input
          className="input date-value-picker-time"
          value={text}
          placeholder="Time"
          aria-label={`${label} time`}
          onFocus={onActivate}
          onChange={(e) => setText(e.target.value)}
          onBlur={apply}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            apply()
            onEnter()
          }}
        />
      )}
      {!(times && point) && <span />}
      {onRemove ? (
        <button type="button" className="date-value-picker-remove" onClick={onRemove} aria-label="Remove the end" title="Remove the end">
          <Icon name="dismiss" size={12} />
        </button>
      ) : (
        <span />
      )}
    </div>
  )
}

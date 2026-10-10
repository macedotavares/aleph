import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  compareDateTimes,
  dateValueLabel,
  formatTimeOfDay,
  maskTimeOfDay,
  normalizeDateValue,
  readTypedTime,
  type DateTime,
  type DateValue,
} from '@aleph/shared'
import { CalendarDatePicker } from './CalendarDatePicker.js'
import { Icon } from './Icon.js'
import { parseNaturalDate } from '../lib/natural-dates.js'

// A Date value's picker (docs/plans/datetime.md, DT1): the month grid, and
// under it the value's start and, for a range, its end, each a day and a
// time of day beside it, empty for a day with no time (your third look,
// 2026-10-09: the time was behind "+ Time" on a day-only field). The time
// field is masked: digits, the colon placed as the hour completes, and the
// words (`2pm`, `14h30`) still read on leaving it.
//
// The picker holds a draft (your fourth look, 2026-10-11: a day's click
// used to pick and close at once on a day-only field, so the time field
// was never seen, and the definition's "with time" setting, whose one job
// that was, is gone). A click on the grid sets whichever end is active and
// puts the caret in that end's time field, so a time is the next thing
// typed. Done, Enter anywhere, and a press outside write the draft, one
// undo step; Escape closes without writing.
//
// Above the month, a field takes a date in words, in English or Portuguese
// ("amanhã 15h", "next friday 2pm-3pm", DT2): what it reads shows under it
// and becomes the draft, and Enter writes it.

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
  onWrite,
  onClose,
  triggerRef,
  initialText = '',
}: {
  anchorRect: DOMRect
  /** The value the cell holds, or null when it holds none. */
  value: DateValue | null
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
  const finish = useCallback(() => {
    const d = draftRef.current
    onClose()
    if (d !== null) onWrite(normalizeDateValue(d))
  }, [onClose, onWrite])

  // The end whose time field takes the caret once the render that shows
  // it has committed: after a day's click, and after "+ End".
  const startTimeRef = useRef<HTMLInputElement>(null)
  const endTimeRef = useRef<HTMLInputElement>(null)
  const focusTime = useRef<End | null>(null)
  useLayoutEffect(() => {
    const which = focusTime.current
    if (which === null) return
    focusTime.current = null
    const input = (which === 'start' ? startTimeRef : endTimeRef).current
    if (!input) return
    input.focus()
    input.select()
  })

  const pick = (y: number, m: number, d: number) => {
    const cur = draftRef.current
    const at = (old: DateTime | null): DateTime => ({ y, m, d, time: old?.time ?? null })
    if (cur === null || active === 'start') {
      setDraft({ start: at(cur?.start ?? null), end: cur?.end ?? null })
      focusTime.current = 'start'
      return
    }
    const end = at(cur.end)
    // An end before the start swaps with it, the end staying active.
    if (compareDateTimes(end, cur.start) < 0) setDraft({ start: end, end: cur.start })
    else setDraft({ start: cur.start, end })
    focusTime.current = 'end'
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
    focusTime.current = 'end'
  }

  const dropEnd = () => {
    const d = draftRef.current
    if (d !== null) setDraft({ start: d.start, end: null })
    setActive('start')
    focusTime.current = 'start'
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
        timeRef={startTimeRef}
        onActivate={() => setActive('start')}
        onTime={(t) => setTime('start', t)}
        onEnter={finish}
      />
      {draft?.end && (
        <EndRow
          label="End"
          point={draft.end}
          active={active === 'end'}
          timeRef={endTimeRef}
          onActivate={() => setActive('end')}
          onTime={(t) => setTime('end', t)}
          onEnter={finish}
          onRemove={dropEnd}
        />
      )}
      <div className="date-value-picker-actions">
        {!draft?.end && (
          <button type="button" className="date-value-picker-add-end" onClick={addEnd}>
            + End
          </button>
        )}
        <button type="button" className="btn btn--primary date-value-picker-done" onClick={finish}>
          Done
        </button>
      </div>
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
      onEnter={finish}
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
  timeRef,
  onActivate,
  onTime,
  onEnter,
  onRemove,
}: {
  label: string
  point: DateTime | null
  active: boolean
  timeRef: React.RefObject<HTMLInputElement>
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
  // On leaving the field: what it reads is written and shown whole
  // (`13` → `13:00`); what it can't read goes back to the time it had.
  const apply = (): void => {
    if (text.trim() === '') return onTime(null)
    const t = readTypedTime(text)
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
      {point ? (
        <input
          ref={timeRef}
          className="input date-value-picker-time"
          value={text}
          placeholder="Time"
          aria-label={`${label} time`}
          autoComplete="off"
          spellCheck={false}
          onFocus={onActivate}
          onChange={(e) => setText(maskTimeOfDay(text, e.target.value))}
          onBlur={apply}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            apply()
            onEnter()
          }}
        />
      ) : (
        <span />
      )}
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

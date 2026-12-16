import { useRef, useState } from 'react'
import type { TypedValue } from '@aleph/shared'
import { dateValueLabel, formatDateValue, parseDateValue } from '@aleph/shared'
import { DateValuePicker, type LiveDate } from './DateValuePicker.js'
import { DatePickerTrigger } from './buttons/DatePickerTrigger.js'
import { Icon } from './Icon.js'

// A clause's date (2026-10-12): the Date value's picker (`DateValuePicker`),
// one point, the time beside the day where the clause compares with a
// moment, and the live Today, Now and This day it can take, which used to be pills
// beside it. `raw` is a Date value's point, `YYYY-MM-DD` or
// `YYYY-MM-DDTHH:MM`, so it compares with `bpv.value` as text; the chip
// names it as a cell does. A live value's chip is lowercase, as the words a
// clause reads in.
const CHIP_LABELS: Record<LiveDate, string> = { today: 'today', now: 'now', 'this-day': 'this day' }

export function DateClauseValue({
  value,
  onChange,
  onSetConstant,
  constants = ['today', 'now'],
  withTime = true,
}: {
  value: TypedValue | null
  onChange: (v: TypedValue | null) => void
  onSetConstant: (c: LiveDate) => void
  // The live values offered in the picker.
  constants?: LiveDate[]
  // A time beside the day: off for a whole day ("on").
  withTime?: boolean
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null)
  const constant = value?.dateConstant ?? null
  const isConstant = constant !== null
  const point = value?.raw ? parseDateValue(value.raw) : null

  const openPicker = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setPickerAnchor((prev) => (prev ? null : rect))
  }
  const closePicker = () => {
    setPickerAnchor(null)
  }

  const triggerLabel =
    constant !== null ? CHIP_LABELS[constant] : point !== null ? dateValueLabel(point) : value !== null && value.raw !== '' ? value.raw : 'Pick a date'

  return (
    <div className="search-clause-single-value date-property-row">
      {isConstant || value?.raw ? (
        // A chosen value, a day, a moment or the live "today", is the
        // clause's one value chip, as a value list's are (2026-10-11).
        <span className="search-clause-chip">
          {triggerLabel}
          <button
            className="search-clause-chip-remove"
            aria-label="Remove"
            onClick={() => {
              onChange(null)
            }}
          >
            <Icon name="dismiss" size={12} />
          </button>
        </span>
      ) : null}
      <DatePickerTrigger triggerRef={triggerRef} onClick={openPicker} emptyLabel={isConstant || value?.raw ? null : 'Pick a date'} title="Pick a date" />
      {pickerAnchor && (
        <DateValuePicker
          anchorRect={pickerAnchor}
          value={point !== null ? { start: withTime ? point.start : { ...point.start, time: null }, end: null } : null}
          single
          withTime={withTime}
          live={constants}
          onLive={onSetConstant}
          onWrite={(v) => {
            const start = withTime ? v.start : { ...v.start, time: null }
            onChange({ type: 'date', raw: formatDateValue({ start, end: null }) })
          }}
          onClose={closePicker}
          triggerRef={triggerRef}
        />
      )}
    </div>
  )
}

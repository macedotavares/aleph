import { useCallback, useRef, useState } from 'react'
import { CalendarDatePicker } from './CalendarDatePicker.js'
import { formatIsoDateLabel, isoDateString, parseIsoDate } from '../lib/calendar.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

// Date-typed property cell.
//
// A date value is a clone of the corresponding day block under
// `Days > Year > Month > Day` — same model as @-mentioning the day
// block inline. The property value's `ref_block_id` points at the day
// so the day's references panel surfaces this block under "Appears as
// property" automatically. `bpv.value` is stored as ISO `YYYY-MM-DD`
// for sortable comparisons; the displayed pill uses
// `formatIsoDateLabel` to read in the same form day blocks use
// elsewhere.
//
// Visual: the date renders as a regular `.inline-link` pill — the same
// primitive every other block clone uses. Clicking the pill navigates
// to the day block (just like clicking any inline-link). A small
// calendar-icon button next to the pill opens the picker for a
// different date. When the value is empty, only the calendar trigger
// is shown (with a "Pick a date" hint).
interface DatePropertyValueProps {
  valueId: string
  isoValue: string             // bpv.value — empty when no date picked yet
  refBlockId: string | null    // bpv.ref_block_id — the day block once picked
  onNavigate?: (blockId: string) => void
  onChanged?: () => void
}

export function DatePropertyValue({
  valueId,
  isoValue,
  refBlockId,
  onNavigate,
  onChanged,
}: DatePropertyValueProps) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null)
  const { bump } = useDataVersion()

  const openPicker = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setPickerAnchor((prev) => (prev ? null : rect))
  }, [])
  const closePicker = useCallback(() => setPickerAnchor(null), [])

  const handlePick = useCallback(async (year: number, month: number, day: number) => {
    closePicker()
    const path = await localDataService.getOrCreateDate(year, month, day)
    const iso = isoDateString(year, month, day)
    await localDataService.rebindPropertyValueRef(valueId, path.dayId, iso)
    bump()
    onChanged?.()
  }, [valueId, closePicker, bump, onChanged])

  const label = isoValue ? formatIsoDateLabel(isoValue) : null
  const selectedDate = isoValue ? parseIsoDate(isoValue) : null
  const dayBlockId = label && refBlockId ? refBlockId : null

  return (
    <span className="date-property-row">
      {dayBlockId ? (
        <span
          className="inline-link"
          data-link-id={dayBlockId}
          onClick={(e) => {
            e.stopPropagation()
            onNavigate?.(dayBlockId)
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {label}
        </span>
      ) : (
        <span className="date-property-empty">Pick a date</span>
      )}
      <button
        ref={triggerRef}
        type="button"
        className="date-property-trigger"
        onClick={openPicker}
        title={dayBlockId ? 'Pick another date' : 'Pick a date'}
        aria-label={dayBlockId ? 'Pick another date' : 'Pick a date'}
      >
        <span className="material-symbols-rounded">calendar_today</span>
      </button>
      {pickerAnchor && (
        <CalendarDatePicker
          anchorRect={pickerAnchor}
          selected={selectedDate}
          onPick={handlePick}
          onClose={closePicker}
          triggerRef={triggerRef}
        />
      )}
    </span>
  )
}

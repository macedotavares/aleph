import { useCallback, useRef, useState, useLayoutEffect } from 'react'
import { dateValueLabel, formatDateValue, parseDateValue, type DateValue } from '@aleph/shared'
import { DateValuePicker } from './DateValuePicker.js'
import { DatePickerTrigger } from './buttons/DatePickerTrigger.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'

// Date-typed property cell (docs/plans/datetime.md, DT1).
//
// A Date value is a day, a moment or a range, kept as its value string in
// `bpv.value` and as an active Org timestamp in the file. The day it starts
// on is reached by date: its References list the value by matching dates,
// and the pill opens it, made if it doesn't exist yet, as navigating to a
// date does.
//
// Visual: the value renders as a regular `.inline-link` pill, the primitive
// every link to a block uses, labelled "Thursday, 8 October, 14:00–15:30".
// A small calendar-icon button next to the pill opens the picker. When the
// value is empty, the trigger carries the words "Pick a date" beside its
// icon, and the whole of it opens the picker. Text that isn't a date (a
// field retyped to Date) shows as it is, beside the trigger.
interface DatePropertyValueProps {
  valueId: string
  /** `bpv.value`: the value string, '' when nothing is picked yet. */
  value: string
  /** The definition's "with time". */
  withTime: boolean
  /** The value was just made by a click on "Pick a date": the picker opens with the cell. */
  openOnMount?: boolean
  /** What was typed on the empty row, for the picker's "Type a date". */
  seed?: string
  onNavigate?: (blockId: string) => void
  onChanged?: () => void
}

export function DatePropertyValue({ valueId, value, withTime, openOnMount = false, seed = '', onNavigate, onChanged }: DatePropertyValueProps) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null)
  const { bump } = useDataVersion()
  // Once, as the cell mounts: the click that made the value was on "Pick a
  // date", so the picker is what it asked for. Before the paint, so the
  // picker's field holds focus in the same task that took the + row away,
  // and a key typed meanwhile has somewhere to land.
  useLayoutEffect(() => {
    if (openOnMount && value.trim() === '' && triggerRef.current) setPickerAnchor(triggerRef.current.getBoundingClientRect())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openPicker = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setPickerAnchor((prev) => (prev ? null : rect))
  }, [])
  const closePicker = useCallback(() => setPickerAnchor(null), [])

  const parsed = parseDateValue(value)

  const write = useCallback(async (next: DateValue) => {
    const text = formatDateValue(next)
    if (text === value) return
    await localDataService.setDatePropertyValue(valueId, text, value)
    bump()
    onChanged?.()
  }, [valueId, value, bump, onChanged])

  const openDay = useCallback(async () => {
    if (parsed === null) return
    const { y, m, d } = parsed.start
    const path = await localDataService.getOrCreateDate(y, m, d)
    onNavigate?.(path.dayId)
  }, [parsed, onNavigate])

  return (
    <span className="date-property-row date-property-cell">
      {parsed ? (
        <span
          className="inline-link"
          onClick={(e) => {
            e.stopPropagation()
            void openDay()
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {dateValueLabel(parsed)}
        </span>
      ) : value.trim() !== '' ? (
        <span className="date-property-text">{value}</span>
      ) : null}
      <DatePickerTrigger
        triggerRef={triggerRef}
        onClick={openPicker}
        emptyLabel={value.trim() !== '' ? null : 'Pick a date'}
        title={parsed ? 'Pick another date' : 'Pick a date'}
      />
      {pickerAnchor && (
        <DateValuePicker
          initialText={openOnMount ? seed : ''}
          anchorRect={pickerAnchor}
          value={parsed}
          withTime={withTime}
          onWrite={(next) => void write(next)}
          onClose={closePicker}
          triggerRef={triggerRef}
        />
      )}
    </span>
  )
}

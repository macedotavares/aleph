import { useCallback, useRef, useState, useLayoutEffect } from 'react'
import { dateValueLabel, formatDateValue, parseDateValue, repeaterOf, repeaterWords, type DateShow, type DateValue } from '@aleph/shared'
import { DateValuePicker } from './DateValuePicker.js'
import { PillWidget } from './PillWidget.js'
import { DatePickerTrigger } from './buttons/DatePickerTrigger.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { ringRowBell } from '../lib/row-bell.js'
import { Icon } from './Icon.js'

// Date-typed property cell (docs/plans/datetime.md, DT1).
//
// A Date value is a day, a moment or a range, kept as its value string in
// `bpv.value` and as an active Org timestamp in the file. The day it starts
// on is reached by date: its References list the value by matching dates.
//
// Visual (the fifth look, 2026-10-11): the value is a pill, the widget every
// pill is (`PillWidget`), labelled "Thursday, 8 October, 14:00–15:30", and
// the row's bullet is the diamond, which a double press opens the day by. A
// press on the pill selects it; a press on the room around it places the
// caret beside it; Backspace selects it, and Backspace again removes the
// value. Typing beside it does nothing. Enter or a double press opens the
// picker, as does the calendar icon after the pill. When the value is empty,
// the trigger carries the words "Pick a date" beside its icon, and the whole
// of it opens the picker. Text that isn't a date (a field retyped to Date)
// is the pill's text, removed the same way.
interface DatePropertyValueProps {
  valueId: string
  /** The value's own block, which the pill stands for in the row. */
  blockId: string
  /** `bpv.value`: the value string, '' when nothing is picked yet. */
  value: string
  /** The value was just made by a click on "Pick a date": the picker opens with the cell. */
  openOnMount?: boolean
  /** What was typed on the empty row, for the picker's "Type a date". */
  seed?: string
  /** The pill's Backspace on the selected pill, and Cmd+Backspace: the value goes. */
  onRemove: () => void
  /** ← from the pill's left: the field's name. */
  onPrevCell?: (() => void) | undefined
  /** Cmd+Shift+↑/↓: the value among the field's others. */
  onMove: (direction: 'up' | 'down') => void
  /** A tick can happen on the value's holder: the picker offers a repeat (DT4). */
  repeatable?: boolean | undefined
  /** The value's repeater as its stamp holds it (`+1w`), when it has one. */
  repeat?: string | undefined
  /** What the field shows of a value, and what its picker offers (docs/plans/date-display.md). */
  show?: DateShow | undefined
}

// Typing beside a date's pill does nothing (your answer, 2026-10-11). The
// pill takes a handler all the same: a pill with none has no caret slots,
// and the caret beside the pill is what Backspace starts from.
const typingIsInert = () => {}

// A Date value keeps no children: Shift+Enter, which makes one on a value
// row, rings the bell. Tab and Shift+Tab ring too, as on every value: a
// field's values are a set, not an outline (your answers, 2026-10-09 and 13).
const ringOnShiftEnter = () => { ringRowBell(document.activeElement) }
const ringOnIndent = () => { ringRowBell(document.activeElement) }

export function DatePropertyValue({ valueId, blockId, value, openOnMount = false, seed = '', onRemove, onPrevCell, onMove, repeatable = false, repeat, show = 'both' }: DatePropertyValueProps) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null)
  const { bump } = useDataVersion()
  // Once, as the cell mounts: the click that made the value was on "Pick a
  // date", so the picker is what it asked for. Before the paint, so the
  // picker's field holds focus in the same task that took the + row away,
  // and a key typed meanwhile has somewhere to land.
  useLayoutEffect(() => {
    if (openOnMount && value.trim() === '' && triggerRef.current) setPickerAnchor(triggerRef.current.getBoundingClientRect())
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the cell mounts
  }, [])

  const openPicker = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setPickerAnchor((prev) => (prev ? null : rect))
  }, [])

  // Opened from the pill (Enter, a double press), the picker hands the
  // caret back to it when it closes with nothing else focused: after Done,
  // Enter or Escape, not after a press on another row.
  const fromPill = useRef(false)
  const openFromPill = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    fromPill.current = true
    setPickerAnchor(trigger.getBoundingClientRect())
  }, [])
  const closePicker = useCallback(() => {
    setPickerAnchor(null)
    if (!fromPill.current) return
    fromPill.current = false
    const pill = triggerRef.current?.closest<HTMLElement>('[data-pill-widget]')
    requestAnimationFrame(() => {
      if (!pill?.isConnected) return
      const active = document.activeElement
      if (active !== null && active !== document.body) return
      pill.dataset.enterSlot = 'select'
      pill.focus()
    })
  }, [])

  const parsed = parseDateValue(value)

  // `repeatAfter`: the repeater the pick set, '' when it dropped one (DT4).
  const write = useCallback(async (next: DateValue, repeatAfter?: string) => {
    const text = formatDateValue(next)
    if (text === value && repeatAfter === undefined) return
    const change = repeatAfter === undefined ? undefined : { before: repeat ?? '', after: repeatAfter }
    await localDataService.setDatePropertyValue(valueId, text, value, change)
    bump()
  }, [valueId, value, repeat, bump])

  const trigger = (
    <DatePickerTrigger
      triggerRef={triggerRef}
      onClick={openPicker}
      emptyLabel={value.trim() !== '' ? null : 'Pick a date'}
      title={parsed ? 'Pick another date' : 'Pick a date'}
    />
  )
  const picker = pickerAnchor && (
    <DateValuePicker
      initialText={openOnMount ? seed : ''}
      anchorRect={pickerAnchor}
      value={parsed}
      onWrite={(next, repeatAfter) => void write(next, repeatAfter)}
      onClose={closePicker}
      triggerRef={triggerRef}
      repeatable={repeatable}
      repeat={repeat ?? null}
      show={show}
    />
  )
  // A repeating value says so beside its pill, the words in the tooltip;
  // a click opens the picker, as the calendar's does (DT4).
  const repeater = repeat === undefined ? null : repeaterOf(repeat)
  const repeatWords = repeater === null ? '' : `${repeaterWords(repeater)} (${String(repeat)})`
  const repeatIcon = repeater !== null && (
    <button
      type="button"
      className="date-property-trigger date-property-repeat"
      onClick={() => { if (triggerRef.current) setPickerAnchor(triggerRef.current.getBoundingClientRect()) }}
      title={repeatWords}
      aria-label={repeatWords}
    >
      <Icon name="arrow_repeat_all" size={16} />
    </button>
  )

  if (value.trim() === '') {
    return (
      <span className="date-property-row date-property-cell">
        {trigger}
        {picker}
      </span>
    )
  }
  return (
    <>
      <PillWidget
        content={parsed ? dateValueLabel(parsed, show) : value}
        blockId={blockId}
        onAddText={typingIsInert}
        onEditCanonical={openFromPill}
        // Enter from either side of the pill opens the picker too: a Date
        // value makes no sibling by Enter.
        onEnterSibling={openFromPill}
        onDetach={onRemove}
        onPrevCell={onPrevCell}
        onIndent={ringOnIndent}
        onMove={onMove}
        onShiftEnter={ringOnShiftEnter}
        after={repeatIcon ? <>{trigger}{repeatIcon}</> : trigger}
      />
      {picker}
    </>
  )
}

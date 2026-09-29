import type { MouseEvent, Ref } from 'react'
import { Icon } from '../Icon.js'

/**
 * The control that opens the date picker, beside a date or in its place.
 *
 * Beside a date it is the calendar icon alone. With no date yet it carries
 * the words too, so a click anywhere on "Pick a date" opens the picker: the
 * words used to sit in a span beside the button, and only the icon took the
 * click. One component for a date property's cell and a search clause's
 * date, so the two stay alike.
 */
export function DatePickerTrigger({
  triggerRef,
  onClick,
  emptyLabel,
  title,
}: {
  triggerRef: Ref<HTMLButtonElement>
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
  /** The words shown when there is no date yet; null beside a date. */
  emptyLabel: string | null
  title: string
}) {
  return (
    <button
      ref={triggerRef}
      type="button"
      className={`date-property-trigger${emptyLabel !== null ? ' date-property-trigger--empty' : ''}`}
      onClick={onClick}
      title={title}
      aria-label={title}
    >
      {emptyLabel !== null && <span className="date-property-empty">{emptyLabel}</span>}
      <Icon name="calendar_ltr" size={16} />
    </button>
  )
}

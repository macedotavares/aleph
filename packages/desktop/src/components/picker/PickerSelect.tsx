import { useRef, useState } from 'react'
import { isNearMatch, rankByWords } from '@aleph/shared'
import { SelectButton } from '../buttons/Select.js'
import { PickerPopover, type PickerItem } from './PickerPopover.js'

/** The most choices the popover shows without scrolling: a longer list takes a search field. */
const READ_AT_A_GLANCE = 10

export interface PickerChoice<V extends string = string> {
  value: V
  label: string
}

/**
 * A dropdown that opens the shared picker: one choice of several, the present
 * one marked and where the keyboard starts. It takes the look of `Select`, the
 * native one. A list that scrolls has a search field over it, by the search
 * rule; a shorter one has none, and a letter goes to the row it starts (#2490).
 * Every choice in View… and in a search's criteria is this.
 */
export function PickerSelect<V extends string>({
  label,
  className,
  value,
  choices,
  shown,
  emptyText,
  onChange,
}: {
  /** Its accessible name. */
  label?: string
  className?: string
  /** The present choice; one not among `choices` marks none. */
  value: V | null
  choices: ReadonlyArray<PickerChoice<V>>
  /** What the button reads where `value` names none of the choices. */
  shown?: string | undefined
  /** What the open list says when nothing matches. */
  emptyText?: string
  /** Hears a pick of another choice than the present one. */
  onChange: (value: V) => void
}) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const current = choices.find((c) => c.value === value)

  // The focus goes back to the button, as it stays on a native select.
  const close = () => {
    setOpen(false)
    buttonRef.current?.focus({ preventScroll: true })
  }
  const load = (query: string): Promise<PickerItem[]> =>
    Promise.resolve(
      rankByWords(choices, query, (c) => c.label).map(({ item, match }) => ({
        id: item.value,
        label: item.label,
        ...(match !== null && isNearMatch(match) ? { near: true } : {}),
      })),
    )

  return (
    <>
      <SelectButton
        ref={buttonRef}
        className={className}
        aria-label={label}
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          e.preventDefault()
          e.stopPropagation()
          setOpen(true)
        }}
      >
        {current?.label ?? shown ?? ''}
      </SelectButton>
      {open && (
        <PickerPopover
          anchorEl={buttonRef.current}
          trigger={buttonRef.current}
          search={choices.length > READ_AT_A_GLANCE}
          load={load}
          isSelected={(item) => item.id === value}
          {...(value !== null ? { startOn: value } : {})}
          {...(emptyText !== undefined ? { emptyText } : {})}
          onPick={(item) => {
            close()
            const picked = choices.find((c) => c.value === item.id)
            if (picked !== undefined && picked.value !== value) onChange(picked.value)
          }}
          onClose={close}
        />
      )}
    </>
  )
}

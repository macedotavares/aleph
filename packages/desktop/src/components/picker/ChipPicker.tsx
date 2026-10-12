import { Fragment, useRef, useState, type ReactNode } from 'react'
import { PickerPopover, type PickerItem } from './PickerPopover.js'
import { Icon } from '../Icon.js'

// A set of chosen items as chips, plus a `+ <noun>` trigger opening the
// shared `PickerPopover` in toggle mode: picking an entry adds it, picking a
// chosen one takes it out. The property clause's values and the tag
// clause's tags are both this.
//
// The picker stays open after a pick, so several can be taken in a row, and
// a caller that refuses one (the tag clause does, when a tag would orphan a
// property clause) leaves the user where they can choose another.
//
// `single` holds at most one item (a node clause's X, a property's "is"
// value): a pick replaces it and closes, and the chip itself reopens the
// picker. A `muted` chip is one the caller marks as stale — a value no block
// has now, a node that no longer exists — and `title` says why. `renderChip`
// draws a chosen item as the caller's own primitive: the tag clause's tags
// are the rows' `TagChip`s (2026-10-11).
export function ChipPicker({
  selected,
  load,
  onPick,
  onRemove,
  noun,
  placeholder,
  emptyText,
  single = false,
  renderChip,
}: {
  selected: PickerItem[]
  load: (query: string) => Promise<PickerItem[]>
  onPick: (item: PickerItem) => void
  onRemove: (item: PickerItem) => void
  noun: string
  placeholder?: string
  emptyText?: string
  single?: boolean
  renderChip?: (item: PickerItem, remove: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  // The `+ <noun>` button, or a single chip's label: whichever opens the picker.
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selectedIds = new Set(selected.map((s) => s.id))
  const showTrigger = !single || selected.length === 0

  return (
    <div className="search-clause-values" ref={wrapRef}>
      {selected.map((item) => renderChip !== undefined ? (
        <Fragment key={item.id}>{renderChip(item, () => onRemove(item))}</Fragment>
      ) : (
        <span
          key={item.id}
          className={`search-clause-chip${item.muted ? ' chip--muted' : ''}`}
          title={item.title}
        >
          {single ? (
            <button
              ref={triggerRef}
              type="button"
              className="search-clause-chip-label"
              onClick={() => setOpen((o) => !o)}
            >
              {item.label || '(empty)'}
            </button>
          ) : (
            item.label || '(empty)'
          )}
          <button
            type="button"
            className="search-clause-chip-remove"
            aria-label={`Remove ${item.label}`}
            onClick={() => onRemove(item)}
          >
            <Icon name="dismiss" size={12} />
          </button>
        </span>
      ))}
      {showTrigger && (
        <button
          ref={triggerRef}
          type="button"
          className="search-clause-add-value"
          onClick={() => setOpen((o) => !o)}
        >
          + {noun}
        </button>
      )}
      {open && (
        <PickerPopover
          anchorEl={showTrigger ? triggerRef.current : wrapRef.current}
          trigger={triggerRef.current}
          load={load}
          isSelected={(item) => selectedIds.has(item.id)}
          onPick={(item) => {
            if (single) {
              setOpen(false)
              if (!selectedIds.has(item.id)) onPick(item)
              return
            }
            if (selectedIds.has(item.id)) {
              onRemove(item)
              return
            }
            onPick(item)
          }}
          onClose={() => setOpen(false)}
          {...(placeholder !== undefined ? { placeholder } : {})}
          {...(emptyText !== undefined ? { emptyText } : {})}
        />
      )}
    </div>
  )
}

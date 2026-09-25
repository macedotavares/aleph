import { useRef, useState } from 'react'
import { PickerPopover, type PickerItem } from './PickerPopover.js'

// A set of chosen items as chips, plus a `+ <noun>` trigger opening the
// shared `PickerPopover` in toggle mode: picking an entry adds it, picking a
// chosen one takes it out. The property clause's values and the tag
// clause's tags are both this.
//
// The picker stays open after a pick, so several can be taken in a row, and
// a caller that refuses one (the tag clause does, when a tag would orphan a
// property clause) leaves the user where they can choose another.
export function ChipPicker({
  selected,
  load,
  onPick,
  onRemove,
  noun,
  placeholder,
  emptyText,
}: {
  selected: PickerItem[]
  load: (query: string) => Promise<PickerItem[]>
  onPick: (item: PickerItem) => void
  onRemove: (item: PickerItem) => void
  noun: string
  placeholder?: string
  emptyText?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selectedIds = new Set(selected.map((s) => s.id))

  return (
    <div className="search-clause-values">
      {selected.map((item) => (
        <span key={item.id} className="search-clause-chip">
          {item.label || '(empty)'}
          <button
            type="button"
            className="search-clause-chip-remove"
            aria-label={`Remove ${item.label}`}
            onClick={() => onRemove(item)}
          >
            ×
          </button>
        </span>
      ))}
      <button
        ref={triggerRef}
        type="button"
        className="search-clause-add-value"
        onClick={() => setOpen((o) => !o)}
      >
        + {noun}
      </button>
      {open && (
        <PickerPopover
          anchorEl={triggerRef.current}
          load={load}
          isSelected={(item) => selectedIds.has(item.id)}
          onPick={(item) => {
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

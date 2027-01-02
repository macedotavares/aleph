import { useEffect, useLayoutEffect, useRef } from 'react'
import { useDismiss } from '../../hooks/useDismiss.js'
import { PortaledAutocomplete } from '../AutocompletePopups.js'
import { PickerRow, type PickerItem } from './PickerRow.js'

// The picker's surface and rows under a field that is already on screen
// (backlog #2473), where `PickerPopover` brings a search box of its own. It is
// as wide as the field, and it closes by the popover rule (`useDismiss`), a
// press on the field aside. The caller holds what is typed, which row is
// highlighted and the field's keys.
export function PickerUnderInput({
  anchorEl,
  label,
  className,
  items,
  active,
  onActive,
  onPick,
  onClose,
}: {
  /** The field's box: the list opens under it, at its width. */
  anchorEl: HTMLElement
  /** The list's accessible name. */
  label: string
  className: string
  items: PickerItem[]
  /** The highlighted row, or -1 for none. */
  active: number
  onActive: (index: number) => void
  onPick: (item: PickerItem) => void
  onClose: () => void
}) {
  const surfaceRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  useDismiss(surfaceRef, onClose, { within: anchorEl })

  useLayoutEffect(() => {
    if (surfaceRef.current) surfaceRef.current.style.width = `${anchorEl.offsetWidth}px`
  }, [anchorEl])

  // Keep the keyboard's row in view where a short window makes the list scroll.
  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>(`[data-picker-index="${active}"]`)
    // jsdom lays nothing out and has no scrollIntoView.
    if (row && 'scrollIntoView' in row) row.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <PortaledAutocomplete className={`picker-popover ${className}`} anchorEl={anchorEl} surfaceRef={surfaceRef}>
      <div className="picker-body">
        <div ref={listRef} className="picker-list overlay-scroll" role="group" aria-label={label}>
          {items.map((item, index) => (
            <PickerRow
              key={item.id}
              item={item}
              index={index}
              active={index === active}
              onActive={() => {
                onActive(index)
              }}
              onPick={() => {
                onPick(item)
              }}
            />
          ))}
        </div>
      </div>
    </PortaledAutocomplete>
  )
}
